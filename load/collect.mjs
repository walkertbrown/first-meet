#!/usr/bin/env node
// Phase 9's numbers k6 can't see, from staging's database, read only. Run it after a part has drained.
//   DATABASE_URL=<staging> node load/collect.mjs --run <RUN_ID> [--part steady|burst|failure|cards] [--since <ISO>]
// It finds the run's lifters by name ("Load <RUN_ID> <part> …", as the k6 scripts make them) and prints, per part:
//   upload to lights (median, p95, max: the server's own upload_to_lights_s), lost attempts (uploaded, still
//   undecided: must be 0), judge_unavailable close calls, the longest queue (attempts uploaded and not yet
//   called, at their most), the drain (first upload to last call; the burst's done line), and for the window the
//   part ran in: workers started and the most alive at once, attempts per worker, run starts refused (429).
//   For cards: the clips queued, made and failed, and any clip run that failed on its end card (must be 0).
// It prints numbers only: no names, no ids, no values from the environment.
import { args, partStats, printNumbers, runPattern, workerStats } from './helpers.mjs';
import { readOnlySql } from './db.mjs';

const a = args(process.argv.slice(2));
const run = a.run ?? process.env.RUN_ID;
let pattern;
try { pattern = runPattern(run); } catch (e) { console.error(e.message); process.exit(2); }
const parts = a.part ? [String(a.part)] : ['steady', 'burst', 'failure', 'cards'];
const sql = readOnlySql();
const now = Date.now();

try {
  for (const part of parts) {
    if (!/^[a-z]+$/.test(part)) throw new Error('bad --part');
    const like = pattern.replace(/%$/, `${part} %`);
    const lifters = await sql`select id from lifters where card_name like ${like}`;
    if (!lifters.length) { console.log(`${part}: no lifters for run ${run}`); continue; }
    const ids = lifters.map(l => l.id);
    if (part === 'cards') { await cards(ids); continue; }
    const attempts = await sql`
      select status, reason, uploaded_at, judged_at from attempts
      where lifter_id = any(${ids}::uuid[]) and uploaded_at is not null`;
    const lights = (await sql`
      select (e.detail->>'upload_to_lights_s')::float8 as s from events e join attempts t on t.id = e.attempt_id
      where e.kind = 'judged' and t.lifter_id = any(${ids}::uuid[])`).map(r => r.s);
    const st = partStats(attempts, lights, now);
    // the window the part ran in: its first upload to its last call (or now)
    const [w] = await sql`
      select min(uploaded_at) as from_at, coalesce(max(judged_at), now()) as to_at from attempts
      where lifter_id = any(${ids}::uuid[]) and uploaded_at is not null`;
    const from = a.since ? new Date(String(a.since)) : w.from_at;
    const workers = from ? await sql`
      select worker_id, started_at, ended_at, last_seen_at, attempts_done from judge_workers
      where started_at <= ${w.to_at} and coalesce(ended_at, last_seen_at, now()) >= ${from}` : [];
    const [r] = from ? await sql`
      select count(*) filter (where kind = 'run_start')::int as run_starts,
             count(*) filter (where kind = 'run_start_failed')::int as run_start_failed,
             count(*) filter (where kind = 'run_start_failed' and detail->>'status' = '429')::int as run_start_429
      from events where kind in ('run_start', 'run_start_failed') and at between ${from} and ${w.to_at}` : [{}];
    console.log(printNumbers(`${part} (run ${run})`, {
      ...st, ...workerStats(workers, now), ...r,
      window_from: from ? new Date(from).toISOString() : null, window_to: new Date(w.to_at).toISOString(),
    }));
  }
} finally { await sql.end(); }

async function cards(ids) {
  const [c] = await sql`
    select count(*) filter (where clip_status is not null)::int as clips_queued_ever,
           count(*) filter (where clip_status = 'ready')::int as clips_ready,
           count(*) filter (where clip_status in ('queued', 'rendering'))::int as clips_still_going,
           count(*) filter (where clip_status = 'failed')::int as clips_failed
    from attempts where lifter_id = any(${ids}::uuid[])`;
  const [e] = await sql`
    select count(*) filter (where e.kind in ('clip_requeued', 'clip_failed') and e.detail->>'why' ilike '%end card%')::int as clip_runs_failed_on_end_card,
           count(*) filter (where e.kind = 'clip_requeued')::int as clip_runs_requeued,
           count(*) filter (where e.kind = 'clip_failed')::int as clip_runs_failed
    from events e join attempts t on t.id = e.attempt_id where t.lifter_id = any(${ids}::uuid[])`;
  const [t] = await sql`
    select min(t.judged_at) as first_total, max(t.judged_at) as last_total from attempts t where t.lifter_id = any(${ids}::uuid[])`;
  const workers = t.first_total ? await sql`
    select worker_id, started_at, ended_at, last_seen_at, attempts_done from judge_workers
    where worker_id like 'c-%' and coalesce(ended_at, last_seen_at, now()) >= ${t.first_total}` : [];
  const ws = workerStats(workers, now);
  console.log(printNumbers(`cards (run ${run})`, {
    totals: ids.length, ...c, ...e,
    clip_workers_started: ws.clip_workers_started, most_clip_workers_alive: ws.most_clip_workers_alive,
    first_total: t.first_total ? new Date(t.first_total).toISOString() : null,
    last_total: t.last_total ? new Date(t.last_total).toISOString() : null,
  }));
}
