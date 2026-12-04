#!/usr/bin/env node
// Samples staging's queue every --every seconds (5) while a part runs, read only, and prints a line each time and
// the worst at the end (Ctrl-C, or --minutes): attempts waiting for the judge, attempts being judged, clips
// waiting, workers alive. collect.mjs gives the longest queue afterwards too, from upload and call times; this is
// the queue as the dispatcher saw it.
//   DATABASE_URL=<staging> node load/watch-queue.mjs [--every 5] [--minutes 40]
import { args } from './helpers.mjs';
import { readOnlySql } from './db.mjs';

const a = args(process.argv.slice(2));
const every = Math.max(1, Number(a.every ?? 5));
const until = a.minutes ? Date.now() + Number(a.minutes) * 60_000 : Infinity;
const sql = readOnlySql();
const worst = { waiting: 0, judging: 0, clips_waiting: 0, workers_alive: 0 };
let stop = false;
process.on('SIGINT', () => { stop = true; });

while (!stop && Date.now() < until) {
  const [r] = await sql`
    select count(*) filter (where kind = 'poses' and worker_id is null)::int as waiting,
           count(*) filter (where kind = 'poses' and worker_id is not null)::int as judging,
           count(*) filter (where kind = 'clip' and worker_id is null)::int as clips_waiting,
           (select count(*)::int from judge_workers where ended_at is null) as workers_alive
    from judge_queue`;
  for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], r[k]);
  console.log(`${new Date().toISOString()} waiting ${r.waiting} judging ${r.judging} clips ${r.clips_waiting} workers ${r.workers_alive}`);
  await new Promise(res => setTimeout(res, every * 1000));
}
console.log(`worst: waiting ${worst.waiting}, judging ${worst.judging}, clips waiting ${worst.clips_waiting}, workers alive ${worst.workers_alive}`);
await sql.end();
