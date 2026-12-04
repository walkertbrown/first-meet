// Burst (phase 9): 300 uploads in one minute (5 a second). Done when the queue drains in 15 minutes or less:
// load/collect.mjs gives the drain (first upload to last lights) from the database.
//   k6 run -e BASE_URL=<staging> -e RUN_ID=<id> load/burst.js
//   COUNT (300), MINUTES (1: the minute they come in), MAX_WAIT_S (1800 here: a lifter at the back may wait past 15 minutes, and that is a number too)
import { arrivals, runId, summaryFiles } from './config.js';
import { oneAttempt } from './lib.js';

const COUNT = Number(__ENV.COUNT || 300);
const MINUTES = Number(__ENV.MINUTES || 1);
const WAIT_S = Number(__ENV.MAX_WAIT_S || 1800);

export const options = {
  scenarios: { burst: { ...arrivals(COUNT / MINUTES, MINUTES, WAIT_S, Number(__ENV.MAX_VUS || COUNT + 50)), preAllocatedVUs: COUNT } },
  summaryTrendStats: ['med', 'p(95)', 'max'],
};

export function setup() { return { run: runId() }; }
export default async function (data) { await oneAttempt(data.run, 'burst', WAIT_S); }
export function handleSummary(data) { return summaryFiles('burst', data.setup_data?.run ?? __ENV.RUN_ID ?? '-', data); }
