// Cards (phase 9, item 120): 200 totals settling in one minute. Each total lands through the real path (staging's
// who=load-total: nine judged lifts on the sample good lift, then clipAfterLights, so her clip is queued and her
// cards are drawn ahead), then she opens her card page after a while, as a lifter does, and her Story is timed.
// It counts how many asked-for Stories were already drawn (the X-Card-Kept header). Whether any clip run failed
// on its end card is in the database, once the clips have drained: load/collect.mjs.
//   k6 run -e BASE_URL=<staging> -e RUN_ID=<id> load/cards.js
//   COUNT (200), MINUTES (1: the minute the totals settle in), CARD_ASK_MIN_S / CARD_ASK_MAX_S (5 / 30: when she opens her card page after her total),
//   CARD_WAIT_S (180: how long her page waits for the Story before it counts as failed)
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { BASE, runId, summaryFiles } from './config.js';
import { lifterName, storyPath } from './parse.js';

const COUNT = Number(__ENV.COUNT || 200);
const MINUTES = Number(__ENV.MINUTES || 1);
const ASK_MIN = Number(__ENV.CARD_ASK_MIN_S || 5);
const ASK_MAX = Number(__ENV.CARD_ASK_MAX_S || 30);
const WAIT_S = Number(__ENV.CARD_WAIT_S || 180);

const asked = new Counter('fm_cards_asked');
const kept = new Counter('fm_cards_kept');
const failed = new Counter('fm_cards_failed');
const storyS = new Trend('fm_card_story_s');
const totalS = new Trend('fm_card_total_s');
const any429 = new Counter('fm_http_429');

export const options = {
  scenarios: {
    cards: {
      executor: 'constant-arrival-rate', rate: Math.round(COUNT / MINUTES), timeUnit: '1m', duration: `${MINUTES}m`,
      preAllocatedVUs: COUNT, maxVUs: COUNT + 20, gracefulStop: `${ASK_MAX + WAIT_S + 60}s`,
    },
  },
  summaryTrendStats: ['med', 'p(95)', 'max'],
};

export function setup() { return { run: runId() }; }

export default function (data) {
  http.cookieJar().clear(BASE);
  const t = http.post(`${BASE}/api/signin/test`, { who: 'load-total', card_name: lifterName(data.run, 'cards', `${__VU}-${__ITER}`) }, { redirects: 0, tags: { name: 'load_total' } });
  if (t.status === 429) any429.add(1);
  if (!check(t, { 'load total: 303 to her card': r => r.status === 303 && /\/me\/card/.test(r.headers.Location || '') })) return;
  const settled = Date.now();
  sleep(ASK_MIN + Math.random() * Math.max(0, ASK_MAX - ASK_MIN));
  const opened = Date.now();
  const page = http.get(`${BASE}/me/card`, { tags: { name: 'card_page' } });
  if (page.status === 429) any429.add(1);
  const path = page.status === 200 ? storyPath(page.body) : null;
  if (!check(path, { 'card page: Story image found': p => !!p })) { failed.add(1); return; }
  asked.add(1);
  const png = http.get(`${BASE}${path}`, { tags: { name: 'card_story' }, timeout: `${WAIT_S}s` });
  if (png.status === 429) any429.add(1);
  if (!check(png, { 'Story PNG: 200': r => r.status === 200 && /image\/png/.test(r.headers['Content-Type'] || '') })) { failed.add(1); return; }
  if (png.headers['X-Card-Kept'] === '1') kept.add(1);
  storyS.add((Date.now() - opened) / 1000);
  totalS.add((Date.now() - settled) / 1000);
}

export function handleSummary(data) { return summaryFiles('cards', data.setup_data?.run ?? __ENV.RUN_ID ?? '-', data); }
