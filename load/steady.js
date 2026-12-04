// Steady (phase 9): 25 attempts a minute for 30 minutes, 750 attempts. Done when the median upload to lights
// is 60 s or less (load/collect.mjs gives the server's own numbers; these are the phones').
//   k6 run -e BASE_URL=<staging> -e RUN_ID=<id> load/steady.js
//   RATE (25 a minute), MINUTES (30)
import { arrivals, MAX_WAIT_S, runId, summaryFiles } from './config.js';
import { oneAttempt } from './lib.js';

const RATE = Number(__ENV.RATE || 25);
const MINUTES = Number(__ENV.MINUTES || 30);

export const options = {
  scenarios: { steady: arrivals(RATE, MINUTES, MAX_WAIT_S, Number(__ENV.MAX_VUS || 400)) },
  // no thresholds that stop the run: every number is wanted, pass or fail
  summaryTrendStats: ['med', 'p(95)', 'max'],
};

export function setup() { return { run: runId() }; }
export default async function (data) { await oneAttempt(data.run, 'steady'); }
export function handleSummary(data) { return summaryFiles('steady', data.setup_data?.run ?? __ENV.RUN_ID ?? '-', data); }
