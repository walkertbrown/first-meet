// The load test's settings, all from the environment (k6 run -e NAME=value, or the shell):
//   BASE_URL     staging's link (required: there is no default remote, so nothing is loaded by mistake)
//   RUN_ID       names this run's lifters ("Load <RUN_ID> <part> <vu>-<iter>"); load/collect.mjs takes the same
//   POLL_S       how often a lifter asks about her attempt (5)
//   MAX_WAIT_S   how long a lifter waits for lights before she counts as unlit (1500; the burst's own default 1800)
//   SUMMARY_DIR  where handleSummary also writes <part>-<RUN_ID>.json (none: stdout only)
// Each part's own settings are in its file.
import { checkRunId } from './parse.js';

export const BASE = (__ENV.BASE_URL || '').replace(/\/+$/, '');
if (!/^https?:\/\/[^/]+/.test(BASE)) throw new Error('BASE_URL is needed, e.g. -e BASE_URL=https://first-meet-web-staging.onrender.com');
export const POLL_S = Number(__ENV.POLL_S || 5);
export const MAX_WAIT_S = Number(__ENV.MAX_WAIT_S || 1500);

/** This run's id: RUN_ID, or a new one. Call it in setup() so every VU gets the same one. */
export function runId() {
  return checkRunId(__ENV.RUN_ID || `r${Date.now().toString(36)}`);
}

export { lifterName } from './parse.js';

/** Arrivals at `perMin` a minute for `minutes`, each lifter waiting up to `waitS` for her lights. */
export function arrivals(perMin, minutes, waitS, maxVUs) {
  return {
    executor: 'constant-arrival-rate',
    rate: perMin,
    timeUnit: '1m',
    duration: `${minutes}m`,
    // a lifter's VU is busy from her start to her lights: about the rate times the longest wait
    preAllocatedVUs: Math.min(maxVUs, Math.max(10, Math.ceil(perMin * 3))),
    maxVUs,
    gracefulStop: `${Math.ceil(waitS + 120)}s`,
  };
}

const METRICS = [
  ['fm_attempts_uploaded', 'count', 'attempts uploaded'],
  ['fm_attempts_lit', 'count', 'attempts with lights'],
  ['fm_attempts_unlit', 'count', 'attempts with no lights by MAX_WAIT_S (lost unless the collector finds them decided)'],
  ['fm_attempts_not_started', 'count', 'lifters whose upload never started (see the checks)'],
  ['fm_demo_cap_429', 'count', 'uploads refused by the demo cap (429)'],
  ['fm_http_429', 'count', 'any 429 the web service answered'],
  ['fm_close_calls', 'count', 'close calls'],
  ['fm_judge_unavailable', 'count', 'close calls because the judge was unavailable'],
  ['fm_upload_to_lights_s', 'trend', 'upload to lights, seconds, as the phone sees it (to within POLL_S)'],
  ['fm_polls_per_attempt', 'trend', 'polls per attempt'],
  ['fm_cards_asked', 'count', 'Story PNGs asked for'],
  ['fm_cards_kept', 'count', 'of those, already drawn when asked for (X-Card-Kept: 1)'],
  ['fm_cards_failed', 'count', 'Story PNGs that never came'],
  ['fm_card_story_s', 'trend', 'card page opened to her Story shown, seconds'],
  ['fm_card_total_s', 'trend', 'her total settled to her Story shown, seconds'],
  ['http_req_failed', 'rate', 'HTTP requests failed'],
  ['data_received', 'count', 'bytes received (all from Render but a few hundred per R2 PUT reply)'],
  ['data_sent', 'count', 'bytes sent (uploads go to R2, not Render)'],
];

const fmt = (v, d = 1) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(d)) : '-');

/** The numbers phase 9's Results need from k6, plainly; the rest come from load/collect.mjs and load/render-metrics.mjs. */
export function summaryText(part, run, data) {
  const lines = [`First Meet load test: ${part}, run ${run}`];
  for (const [name, kind, label] of METRICS) {
    const m = data.metrics[name];
    if (!m) continue;
    const v = m.values;
    if (kind === 'trend') lines.push(`  ${label}: median ${fmt(v.med)}, p95 ${fmt(v['p(95)'])}, max ${fmt(v.max)}`);
    else if (kind === 'rate') lines.push(`  ${label}: ${fmt(v.rate * 100, 2)}%`);
    else lines.push(`  ${label}: ${fmt(v.count, 0)}`);
  }
  const rx = data.metrics.data_received?.values.count;
  if (rx) lines.push(`  received from Render: ${(rx / 1e9).toFixed(3)} GB, $${(rx / 1e9 * 0.15).toFixed(2)} at $0.15/GB`);
  return lines.join('\n') + '\n';
}

export function summaryFiles(part, run, data) {
  const out = { stdout: summaryText(part, run, data) };
  if (__ENV.SUMMARY_DIR) out[`${__ENV.SUMMARY_DIR.replace(/\/+$/, '')}/${part}-${run}.json`] = JSON.stringify({ part, run, metrics: data.metrics }, null, 1);
  return out;
}
