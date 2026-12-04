#!/usr/bin/env node
// The failure part's Render step (phase 9): cancel every find_poses run in flight on staging's judge Workflow,
// through Render's API (DELETE /v1/task-runs/<id>; Workflows can't be paused). With --pause it first turns on
// staging's switch (who=pause-starts), so the dispatcher starts nothing new while the runs go.
//
//   RENDER_API_KEY=… BASE_URL=<staging> RENDER_WORKFLOW_ID=wfl-… JUDGE_WORKFLOW_SLUG=… \
//     node load/cancel-workers.mjs --pause --minutes 5
//
// Which runs: --from render (the default) lists the Workflow's find_poses runs and takes those pending or
// running; --from db takes the run ids of the workers the database has alive (DATABASE_URL, DB_SCHEMA=staging),
// read only. --dry-run lists and cancels nothing.
// It prints status codes and run ids only, never a reply's body: Render's replies can carry values.
import { args, inFlightRuns, PRODUCTION_WORKFLOW_ID, renderApi, safeId } from './helpers.mjs';

const a = args(process.argv.slice(2));
const API = renderApi();
const key = process.env.RENDER_API_KEY ?? '';
const from = a.from === 'db' ? 'db' : 'render';
const dry = !!a['dry-run'];

function die(msg) { console.error(msg); process.exit(2); }

if (!key && !dry) die('RENDER_API_KEY is needed');
const auth = { authorization: `Bearer ${key}`, accept: 'application/json' };

async function pause() {
  const base = (process.env.BASE_URL ?? '').replace(/\/+$/, '');
  if (!base) die('--pause needs BASE_URL (staging)');
  const form = new URLSearchParams({ who: 'pause-starts', minutes: String(a.minutes ?? 5) });
  const r = await fetch(`${base}/api/signin/test`, { method: 'POST', body: form, redirect: 'manual' });
  const until = r.ok ? (await r.json().catch(() => ({}))).paused_until : null;
  console.log(`pause-starts: ${r.status}${typeof until === 'string' && /^[0-9TZ:.-]+$/.test(until) ? ` until ${until}` : ''}`);
  if (!r.ok) die('the switch did not turn on (staging only; is STAGING_TEST_SIGNIN on?)');
}

async function fromRender() {
  const wf = process.env.RENDER_WORKFLOW_ID ?? '';
  const slug = process.env.JUDGE_WORKFLOW_SLUG ?? '';
  if (!/^wfl-/.test(wf)) die('RENDER_WORKFLOW_ID (staging judge, wfl-…) is needed with --from render');
  if (wf === PRODUCTION_WORKFLOW_ID) die("that is production's judge Workflow: refused");
  // without the slug the list would hold render_clip and referee_frames runs too
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) die('JUDGE_WORKFLOW_SLUG is needed with --from render, so only find_poses runs are listed');
  const ids = [];
  let cursor = null;
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({ workflowId: wf, limit: '100' });
    q.set('taskSlug', `${slug}/find_poses`);
    if (cursor) q.set('cursor', cursor);
    const r = await fetch(`${API}/task-runs?${q}`, { headers: auth });
    console.log(`list runs (page ${page + 1}): ${r.status}`);
    if (!r.ok) die('could not list runs');
    const got = inFlightRuns(await r.json().catch(() => []));
    ids.push(...got.ids);
    if (got.count < 100 || !got.cursor) break;
    cursor = got.cursor;
  }
  return ids;
}

async function fromDb() {
  const schema = process.env.DB_SCHEMA ?? '';
  if (schema !== 'staging') die('--from db needs DB_SCHEMA=staging (production is "public": refused)');
  if (!process.env.DATABASE_URL) die('DATABASE_URL (staging) is needed with --from db');
  const { default: postgres } = await import('postgres');
  const sql = postgres(process.env.DATABASE_URL, { max: 1, connection: { search_path: schema, default_transaction_read_only: 'on' } });
  try {
    const rows = await sql`select run_id from judge_workers where ended_at is null and run_id is not null and worker_id like 'w-%'`;
    return rows.map(r => r.run_id);
  } finally { await sql.end(); }
}

if (a.pause && !dry) await pause();
const ids = from === 'db' ? await fromDb() : await fromRender();
console.log(`in flight: ${ids.length}`);
let ok = 0, other = 0;
for (const id of ids) {
  if (dry) { console.log(`would cancel ${safeId(id)}`); continue; }
  const r = await fetch(`${API}/task-runs/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth });
  console.log(`cancel ${safeId(id)}: ${r.status}`);
  if (r.status === 204 || r.status === 200) ok++; else other++;
}
console.log(`cancelled: ${ok}, not cancelled: ${other}`);
