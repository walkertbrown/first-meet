import { checkRunId } from './parse.js';

// The load test's Node helpers (load/cancel-workers.mjs, collect.mjs, render-metrics.mjs, watch.mjs): the parts
// with logic in them, kept here so tests/unit/load-helpers.test.ts covers them without a database or Render.

/** Production's judge Workflow (ids aren't secret): the cancel script refuses it. */
export const PRODUCTION_WORKFLOW_ID = 'wfl-dboh27ajnfac73esfhl0';
/** Production's web service: the metrics script says so when it is asked about it, so a number isn't misread. */
export const PRODUCTION_WEB_ID = 'srv-dbnug9jrjlhs739tptog';
export const STAGING_WEB_ID = 'srv-dbnug9jrjlhs739tpto0';
export const STAGING_WORKFLOW_ID = 'wfl-dboih4p5efls73dvtg1g';

/** Render's run states that are still going, and so can be cancelled. */
export const IN_FLIGHT = ['pending', 'running'];

/**
 * The in-flight find_poses runs in a page of GET /v1/task-runs. Render answers [{ taskRun, cursor }]; a bare
 * run is taken too. Returns the run ids, and the last cursor for the next page.
 */
export function inFlightRuns(page) {
  const list = Array.isArray(page) ? page : [];
  const ids = [];
  let cursor = null;
  for (const item of list) {
    const run = item && typeof item === 'object' && 'taskRun' in item ? item.taskRun : item;
    if (item && typeof item.cursor === 'string') cursor = item.cursor;
    if (run && typeof run.id === 'string' && IN_FLIGHT.includes(String(run.status))) ids.push(run.id);
  }
  return { ids, cursor, count: list.length };
}

/** A Render id as it may be printed: only its own characters, so nothing else in a reply is ever echoed. */
export const safeId = v => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : '?');

/** The q-th quantile (0..1) of numbers, linear between ranks (as Postgres' percentile_cont). */
export function quantile(values, q) {
  const xs = values.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  const pos = (xs.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo);
}

/**
 * The most intervals open at once, and when. Each is [start, end] in ms; an end of null is still open at `now`.
 * An interval that ends at the instant another starts doesn't overlap it.
 */
export function maxOverlap(intervals, now = Date.now()) {
  const marks = [];
  for (const [s, e] of intervals) {
    if (!Number.isFinite(s)) continue;
    const end = e == null ? now : e;
    if (end < s) continue;
    marks.push([s, 1], [end, -1]);
  }
  // ends before starts at the same instant
  marks.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0, best = 0, at = null;
  for (const [t, d] of marks) {
    open += d;
    if (open > best) { best = open; at = t; }
  }
  return { max: best, at };
}

/**
 * The peak of Render metrics series ([{ labels, values: [{ timestamp, value }], unit }]), across every instance,
 * and when. Memory comes in bytes; the caller converts.
 */
export function seriesPeak(series) {
  let peak = null, at = null, unit = null;
  for (const s of Array.isArray(series) ? series : []) {
    for (const v of Array.isArray(s?.values) ? s.values : []) {
      if (typeof v?.value === 'number' && (peak === null || v.value > peak)) { peak = v.value; at = v.timestamp ?? null; unit = s.unit ?? null; }
    }
  }
  return { peak, at, unit };
}

/** The sum over a series (bandwidth comes per bucket). */
export function seriesSum(series) {
  let sum = 0, unit = null;
  for (const s of Array.isArray(series) ? series : []) for (const v of Array.isArray(s?.values) ? s.values : []) {
    if (typeof v?.value === 'number') { sum += v.value; unit = s.unit ?? unit; }
  }
  return { sum, unit };
}

/** Bytes to megabytes, to one place, when the unit says bytes (Render's memory unit); other units as they are. */
export function asMB(value, unit) {
  if (value === null || value === undefined) return null;
  return /byte/i.test(String(unit ?? 'bytes')) ? Math.round(value / 1e5) / 10 : value;
}

/** A run tag as the k6 scripts use it, checked before it goes into a LIKE pattern. */
export function runPattern(run) {
  return `Load ${checkRunId(run)} %`;
}

/** Parses --name value and --flag arguments. */
export function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) out[k] = argv[++i];
    else out[k] = true;
  }
  return out;
}

/**
 * The bandwidth one full run sends from Render, from what one lifter downloads in each part. `sizes` are bytes:
 * platform (her platform page), poll (one attempt poll), apiSmall (each small JSON answer: demo start, the two
 * upload calls, the parts list, uploaded), cardPage, story (the Story PNG), loadTotal (the test route's 303).
 * `parts` say how many lifters and how many polls each. Returns bytes per part and in all.
 */
export function bandwidth(sizes, parts) {
  const attempt = polls => sizes.apiSmall * 5 + sizes.platform + polls * sizes.poll;
  const card = sizes.loadTotal + sizes.cardPage + sizes.story;
  const per = {};
  let total = 0;
  for (const [name, p] of Object.entries(parts)) {
    const b = name === 'cards' ? p.lifters * card : p.lifters * attempt(p.polls);
    per[name] = b;
    total += b;
  }
  return { per, total };
}

const DECIDED = ['judged', 'close_call', 'void'];
const ms = v => (v == null ? null : new Date(v).getTime());

/**
 * One part's numbers from the database's rows (load/collect.mjs reads them; this is the arithmetic).
 * `attempts`: [{ status, reason, uploaded_at, judged_at }] for the part's lifters, the attempt each one uploaded.
 * `lights`: the judged events' upload_to_lights_s (the server's own clock, upload finished to call saved).
 * `now`: when the numbers are read; an attempt still undecided then is lost.
 */
export function partStats(attempts, lights, now = Date.now()) {
  const up = attempts.filter(a => a.uploaded_at != null);
  const decided = up.filter(a => DECIDED.includes(a.status));
  const lost = up.length - decided.length;
  const unavailable = up.filter(a => a.status === 'close_call' && a.reason === 'judge_unavailable').length;
  const firstUp = up.length ? Math.min(...up.map(a => ms(a.uploaded_at))) : null;
  const lastLit = decided.length ? Math.max(...decided.map(a => ms(a.judged_at) ?? 0)) : null;
  // waiting or being judged, at its worst: each attempt from its upload to its call
  const queue = maxOverlap(up.map(a => [ms(a.uploaded_at), ms(a.judged_at)]), now);
  const secs = lights.filter(v => typeof v === 'number');
  return {
    uploaded: up.length,
    decided: decided.length,
    lost,
    judge_unavailable: unavailable,
    // ruled Dec 3 (gap 13): counted apart from lost; over 5% of the part's uploads, it goes to The Playner
    judge_unavailable_pct: up.length ? round1((100 * unavailable) / up.length) : null,
    judge_unavailable_over_5pct: up.length ? unavailable / up.length > 0.05 : false,
    close_calls: up.filter(a => a.status === 'close_call').length,
    upload_to_lights_median_s: round1(quantile(secs, 0.5)),
    upload_to_lights_p95_s: round1(quantile(secs, 0.95)),
    upload_to_lights_max_s: round1(secs.length ? Math.max(...secs) : null),
    longest_queue: queue.max,
    longest_queue_at: queue.at === null ? null : new Date(queue.at).toISOString(),
    drain_s: firstUp !== null && lastLit !== null && lost === 0 ? round1((lastLit - firstUp) / 1000) : null,
  };
}

/**
 * The judge's workers in a window: the most alive at once (poses and clip workers apart), and attempts per worker.
 * `workers`: [{ worker_id, started_at, ended_at, last_seen_at, attempts_done }]. A worker that never ended counts
 * to its last sign of life, or to `now`.
 */
export function workerStats(workers, now = Date.now()) {
  const span = w => [ms(w.started_at), ms(w.ended_at) ?? ms(w.last_seen_at) ?? now];
  const poses = workers.filter(w => String(w.worker_id).startsWith('w-'));
  const clips = workers.filter(w => String(w.worker_id).startsWith('c-'));
  const done = poses.reduce((s, w) => s + (Number(w.attempts_done) || 0), 0);
  return {
    poses_workers_started: poses.length,
    most_poses_workers_alive: maxOverlap(poses.map(span), now).max,
    clip_workers_started: clips.length,
    most_clip_workers_alive: maxOverlap(clips.map(span), now).max,
    most_workers_alive: maxOverlap([...poses, ...clips].map(span), now).max,
    attempts_per_poses_worker: poses.length ? round1(done / poses.length) : null,
  };
}

function round1(v) { return v === null || v === undefined ? null : Math.round(v * 10) / 10; }

/** Prints numbers as `name: value` lines (and nothing that came from a row but numbers, times and counts). */
export function printNumbers(title, o) {
  const lines = [title];
  for (const [k, v] of Object.entries(o)) {
    const ok = v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && /^[0-9TZ:.-]+$/.test(v));
    lines.push(`  ${k}: ${ok ? (v ?? '-') : '?'}`);
  }
  return lines.join('\n');
}

/** Sums a series by one label's value: Render's http-requests by statusCode gives { '200': n, '429': n, … }. */
export function sumByLabel(series, field) {
  const out = {};
  for (const s of Array.isArray(series) ? series : []) {
    const l = (Array.isArray(s?.labels) ? s.labels : []).find(x => x?.field === field);
    const k = l && /^[A-Za-z0-9_.-]{1,32}$/.test(String(l.value)) ? String(l.value) : 'other';
    for (const v of Array.isArray(s?.values) ? s.values : []) if (typeof v?.value === 'number') out[k] = (out[k] ?? 0) + v.value;
  }
  return out;
}

/**
 * Render's API base: https://api.render.com/v1, or RENDER_API for the smoke test's stub, and only on this machine,
 * so the key is never sent anywhere else.
 */
export function renderApi(env = process.env) {
  const v = env.RENDER_API;
  if (!v) return 'https://api.render.com/v1';
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(v)) throw new Error('RENDER_API may only point at this machine (the smoke test)');
  return v.replace(/\/+$/, '');
}
