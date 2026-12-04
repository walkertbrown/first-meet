// Phase 9's load test (plan, "Meet weekend at scale"): what a virtual lifter does, shared by the four parts.
// Plain k6, no extensions and no remote imports. Each lifter goes the way a visitor's phone does:
//   POST /api/demo/start                  a new demo lifter and her squat 1 (the public "Start the demo meet")
//   GET  /platform                        her platform page; her attempt's id is in it
//   POST /api/attempts/:id/upload         start the multipart upload        (a 429 here is the demo cap)
//   POST /api/attempts/:id/upload         sign part 1 (each sample clip, 117 to 559 KB, is one part)
//   PUT  <signed R2 url>                  the clip itself, straight to R2 (not through Render)
//   GET  /api/attempts/:id/upload?upload_id=   the parts R2 has, with their ETags, as the phone reads them
//   POST /api/attempts/:id/uploaded       the stored command times: queued for the judge
//   GET  /api/attempts/:id                every POLL_S (5 s) until her lights (k6 has no SSE)
// The clips are copies of the real sample lifts (content/samples/), never synthetic: a noise clip judges
// differently and costs less, so it would prove nothing. k6 never fetches the pose model or any asset.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { open as fsOpen, SeekMode } from 'k6/experimental/fs';
import { BASE, MAX_WAIT_S, POLL_S } from './config.js';
import { attemptIdFrom, lifterName } from './parse.js';

// The three sample lifts and their stored command times (content/samples/samples.json, `meet`)
export const SAMPLES = [
  { id: 'good-lift', path: '../content/samples/good-lift-wabba.mp4', times: { loaded: 0, squat: 200, rack: 5600 } },
  { id: 'no-lift', path: '../content/samples/no-lift-half-squat-motion.mp4', times: { loaded: 0, squat: 200, rack: 4533 } },
  { id: 'close-call', path: '../content/samples/close-call-box-squat-king-18s.mp4', times: { loaded: 0, squat: 133, rack: 2349 } },
];
// Opened once for all VUs (k6's fs module shares the file); each upload reads it into its own buffer.
const files = await Promise.all(SAMPLES.map(s => fsOpen(s.path)));

export const metrics = {
  uploaded: new Counter('fm_attempts_uploaded'),
  lit: new Counter('fm_attempts_lit'),
  unlit: new Counter('fm_attempts_unlit'),
  failedBeforeUpload: new Counter('fm_attempts_not_started'),
  demoCap429: new Counter('fm_demo_cap_429'),
  any429: new Counter('fm_http_429'),
  uploadToLights: new Trend('fm_upload_to_lights_s'),
  polls: new Trend('fm_polls_per_attempt'),
  closeCalls: new Counter('fm_close_calls'),
  judgeUnavailable: new Counter('fm_judge_unavailable'),
};

const JSON_HEADERS = { 'content-type': 'application/json' };
const DONE = ['judged', 'close_call', 'void'];

function count429(res) {
  if (res && res.status === 429) metrics.any429.add(1);
  return res;
}

async function readClip(i) {
  const f = files[i];
  const size = (await f.stat()).size;
  const buf = new Uint8Array(size);
  await f.seek(0, SeekMode.Start);
  let n = 0;
  while (n < size) {
    const r = await f.read(buf.subarray(n));
    if (r === null) break;
    n += r;
  }
  return buf.buffer;
}

/** A new demo lifter, signed in on this VU's cookie jar. Returns her attempt id, or null. */
export function newDemoLifter(name) {
  http.cookieJar().clear(BASE);
  const start = count429(http.post(`${BASE}/api/demo/start`, { card_name: name, division: 'barbell' }, { redirects: 0, tags: { name: 'demo_start' } }));
  if (!check(start, { 'demo start: 303': r => r.status === 303 })) return null;
  const page = count429(http.get(`${BASE}/platform`, { tags: { name: 'platform' } }));
  const id = page.status === 200 ? attemptIdFrom(page.body) : null;
  check(id, { 'platform: attempt id found': v => !!v });
  return id;
}

/**
 * Uploads sample `i` as her attempt, the phone's way. Returns the time /uploaded answered (ms), or null.
 * A 429 at the start is the demo cap (DEMO_RUNS_PER_DAY): counted, and nothing more is sent.
 */
export async function uploadSample(id, i) {
  const s = SAMPLES[i];
  const base = `${BASE}/api/attempts/${id}/upload`;
  const st = count429(http.post(base, JSON.stringify({ type: 'video/mp4', recorded_at: new Date().toISOString() }), { headers: JSON_HEADERS, tags: { name: 'upload_start' } }));
  if (st.status === 429) { metrics.demoCap429.add(1); return null; }
  if (!check(st, { 'upload start: 200': r => r.status === 200 })) return null;
  const uploadId = st.json('upload_id');
  const signed = count429(http.post(base, JSON.stringify({ upload_id: uploadId, parts: [1] }), { headers: JSON_HEADERS, tags: { name: 'upload_sign' } }));
  if (!check(signed, { 'upload sign: 200': r => r.status === 200 })) return null;
  const url = signed.json('urls.1');
  const put = http.put(url, await readClip(i), { tags: { name: 'r2_put_part' }, timeout: '120s' });
  if (!check(put, { 'R2 part PUT: 200': r => r.status === 200 })) return null;
  const listed = count429(http.get(`${base}?upload_id=${encodeURIComponent(uploadId)}`, { tags: { name: 'upload_parts' } }));
  const parts = listed.status === 200 ? (listed.json('parts') || []).map(p => ({ part: p.part, etag: p.etag })) : [];
  if (!check(parts, { 'R2 lists the part': p => p.length === 1 })) return null;
  const done = count429(http.post(`${BASE}/api/attempts/${id}/uploaded`, JSON.stringify({ upload_id: uploadId, parts, command_times: s.times }), { headers: JSON_HEADERS, tags: { name: 'uploaded' } }));
  if (!check(done, { 'uploaded: 200': r => r.status === 200 })) return null;
  metrics.uploaded.add(1, { sample: s.id });
  return Date.now();
}

/** Polls her attempt every POLL_S until it's decided or MAX_WAIT_S passes. Returns the attempt state, or null. */
export function waitForLights(id, uploadedAt, maxWaitS = MAX_WAIT_S) {
  let polls = 0;
  while ((Date.now() - uploadedAt) / 1000 < maxWaitS) {
    sleep(POLL_S);
    polls++;
    const r = count429(http.get(`${BASE}/api/attempts/${id}`, { tags: { name: 'poll' } }));
    if (r.status !== 200) continue;
    const a = r.json();
    if (a && DONE.includes(a.status)) {
      metrics.polls.add(polls);
      metrics.lit.add(1);
      metrics.uploadToLights.add((Date.now() - uploadedAt) / 1000);
      if (a.status === 'close_call') metrics.closeCalls.add(1);
      if (a.reason === 'judge_unavailable') metrics.judgeUnavailable.add(1);
      return a;
    }
  }
  metrics.polls.add(polls);
  metrics.unlit.add(1);
  return null;
}

/** One virtual lifter, start to lights. `part` names her in the database (load/collect.mjs finds her by it). */
export async function oneAttempt(run, part, maxWaitS = MAX_WAIT_S) {
  const n = `${__VU}-${__ITER}`;
  const id = newDemoLifter(lifterName(run, part, n));
  if (!id) { metrics.failedBeforeUpload.add(1); return; }
  const i = (__VU + __ITER) % SAMPLES.length;
  const at = await uploadSample(id, i);
  if (at === null) { metrics.failedBeforeUpload.add(1); return; }
  waitForLights(id, at, maxWaitS);
}
