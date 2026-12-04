// Failure (phase 9): 25 attempts a minute for 5 minutes (125 attempts) while the dispatcher starts no workers and
// the workers in flight are cancelled through Render's API. Nothing may be lost: the leases run out and requeue,
// and it all drains after the switch ends. Run it with load/failure.sh, which does the switch and the cancel at
// PAUSE_AT_S; this script is the lifters, and a safety net that turns the switch off at the end.
//   RATE (25 a minute), MINUTES (5)
import http from 'k6/http';
import { arrivals, BASE, MAX_WAIT_S, runId, summaryFiles } from './config.js';
import { oneAttempt } from './lib.js';

const RATE = Number(__ENV.RATE || 25);
const MINUTES = Number(__ENV.MINUTES || 5);

export const options = {
  scenarios: { failure: arrivals(RATE, MINUTES, MAX_WAIT_S, Number(__ENV.MAX_VUS || 300)) },
  summaryTrendStats: ['med', 'p(95)', 'max'],
};

export function setup() { return { run: runId() }; }
export default async function (data) { await oneAttempt(data.run, 'failure'); }
// the switch clears itself after its minutes; this only makes sure, once every lifter has her lights
export function teardown() {
  const r = http.post(`${BASE}/api/signin/test`, { who: 'resume-starts' }, { redirects: 0 });
  console.log(`resume-starts: ${r.status}`);
}
export function handleSummary(data) { return summaryFiles('failure', data.setup_data?.run ?? __ENV.RUN_ID ?? '-', data); }
