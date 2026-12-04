// Phase 9's load test, the arithmetic and the parsing (load/helpers.mjs, load/parse.js): what the collectors and
// the cancel script work out from the database's rows and Render's replies, and what k6 reads off the pages.
import { describe, expect, it } from 'vitest';
import {
  args, asMB, bandwidth, inFlightRuns, maxOverlap, partStats, printNumbers, quantile, runPattern, safeId,
  seriesPeak, seriesSum, sumByLabel, workerStats,
} from '../../load/helpers.mjs';
import { attemptIdFrom, checkRunId, lifterName, storyPath } from '../../load/parse.js';

const T = (s: number) => new Date(Date.UTC(2026, 11, 5, 8, 0, s)).toISOString();

describe('load test helpers', () => {
  it('takes only pending and running find_poses runs, and the cursor for the next page', () => {
    const page = [
      { taskRun: { id: 'trn-a', status: 'running' }, cursor: 'c1' },
      { taskRun: { id: 'trn-b', status: 'succeeded' }, cursor: 'c2' },
      { taskRun: { id: 'trn-c', status: 'pending' }, cursor: 'c3' },
      { taskRun: { id: 'trn-d', status: 'canceled' }, cursor: 'c4' },
      { id: 'trn-e', status: 'running' },
    ];
    expect(inFlightRuns(page)).toEqual({ ids: ['trn-a', 'trn-c', 'trn-e'], cursor: 'c4', count: 5 });
    expect(inFlightRuns({ error: 'x' })).toEqual({ ids: [], cursor: null, count: 0 });
  });

  it('prints an id only when it looks like one', () => {
    expect(safeId('trn-dbx01_a')).toBe('trn-dbx01_a');
    expect(safeId('rnd_secret value')).toBe('?');
    expect(safeId({ id: 1 })).toBe('?');
  });

  it('works out quantiles as percentile_cont does', () => {
    expect(quantile([], 0.5)).toBeNull();
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile(Array.from({ length: 101 }, (_, i) => i), 0.95)).toBe(95);
    expect(quantile([10, NaN, 20], 0.5)).toBe(15);
  });

  it('counts the most intervals open at once; one ending as another starts is not an overlap', () => {
    expect(maxOverlap([])).toEqual({ max: 0, at: null });
    expect(maxOverlap([[0, 10], [5, 15], [8, 9]]).max).toBe(3);
    expect(maxOverlap([[0, 10], [10, 20]]).max).toBe(1);
    expect(maxOverlap([[0, null], [5, null]], 100)).toEqual({ max: 2, at: 5 });
    expect(maxOverlap([[NaN, 5], [10, 5]]).max).toBe(0);
  });

  it("reads Render's metrics series: peak across instances, sums, statuses, bytes to MB", () => {
    const mem = [
      { labels: [{ field: 'instance', value: 'a' }], values: [{ timestamp: T(0), value: 2e8 }, { timestamp: T(60), value: 3.1e8 }], unit: 'bytes' },
      { labels: [{ field: 'instance', value: 'b' }], values: [{ timestamp: T(0), value: 2.5e8 }], unit: 'bytes' },
    ];
    expect(seriesPeak(mem)).toEqual({ peak: 3.1e8, at: T(60), unit: 'bytes' });
    expect(asMB(3.1e8, 'bytes')).toBe(310);
    expect(asMB(0.4, 'cpu')).toBe(0.4);
    expect(asMB(null, 'bytes')).toBeNull();
    expect(seriesPeak(null)).toEqual({ peak: null, at: null, unit: null });
    expect(seriesSum([{ values: [{ value: 1 }, { value: 2 }], unit: 'MB' }])).toEqual({ sum: 3, unit: 'MB' });
    const req = [
      { labels: [{ field: 'statusCode', value: '200' }], values: [{ value: 10 }, { value: 5 }] },
      { labels: [{ field: 'statusCode', value: '429' }], values: [{ value: 2 }] },
      { labels: [{ field: 'statusCode', value: 'a b c' }], values: [{ value: 1 }] },
    ];
    expect(sumByLabel(req, 'statusCode')).toEqual({ 200: 15, 429: 2, other: 1 });
  });

  it("a run's lifters are found by name; a run id that isn't plain is refused", () => {
    expect(runPattern('r1abc')).toBe('Load r1abc %');
    expect(() => runPattern("x'; drop")).toThrow(/RUN_ID/);
    expect(() => runPattern('a'.repeat(13))).toThrow(/RUN_ID/);
    expect(checkRunId('p9-1')).toBe('p9-1');
    expect(lifterName('r1abc', 'steady', '12-3')).toBe('Load r1abc steady 12-3');
    expect(lifterName('abcdefghijkl', 'failure', '1234-5678901234567890')).toHaveLength(40);
  });

  it('parses --name value and --flag', () => {
    expect(args(['--run', 'r1', '--dry-run', '--part', 'burst'])).toEqual({ run: 'r1', 'dry-run': true, part: 'burst' });
  });

  it("a part's numbers: lost is uploaded and undecided, the queue at its worst, the drain only when none is lost", () => {
    const rows = [
      { status: 'judged', reason: null, uploaded_at: T(0), judged_at: T(40) },
      { status: 'judged', reason: null, uploaded_at: T(10), judged_at: T(50) },
      { status: 'close_call', reason: 'judge_unavailable', uploaded_at: T(20), judged_at: T(200) },
      { status: 'judged', reason: null, uploaded_at: T(45), judged_at: T(90) },
    ];
    const s = partStats(rows, [40, 40, 45], Date.parse(T(300)));
    expect(s).toMatchObject({
      uploaded: 4, decided: 4, lost: 0, judge_unavailable: 1, close_calls: 1,
      upload_to_lights_median_s: 40, upload_to_lights_max_s: 45, longest_queue: 3, drain_s: 200,
    });
    expect(s.longest_queue_at).toBe(T(20));
    const lost = partStats([...rows, { status: 'queued', reason: null, uploaded_at: T(60), judged_at: null }], [], Date.parse(T(300)));
    expect(lost).toMatchObject({ uploaded: 5, lost: 1, drain_s: null, upload_to_lights_median_s: null });
    expect(partStats([{ status: 'declared', reason: null, uploaded_at: null, judged_at: null }], []).uploaded).toBe(0);
    // ruled Dec 3 (gap 13): judge_unavailable is apart from lost, and flagged over 5% of the uploads
    const cc = (i: number) => ({ status: 'close_call', reason: i < 2 ? 'judge_unavailable' : 'visibility', uploaded_at: T(i), judged_at: T(i + 30) });
    const twenty = Array.from({ length: 20 }, (_, i) => (i < 3 ? cc(i) : { status: 'judged', reason: null, uploaded_at: T(i), judged_at: T(i + 30) }));
    const s20 = partStats(twenty, [], Date.parse(T(300)));
    expect([s20.lost, s20.judge_unavailable, s20.judge_unavailable_pct, s20.judge_unavailable_over_5pct]).toEqual([0, 2, 10, true]);
    const s40 = partStats([...twenty, ...twenty.slice(3).map((r, i) => ({ ...r, uploaded_at: T(100 + i) })), ...twenty.slice(3, 6)], [], Date.parse(T(300)));
    expect([s40.judge_unavailable, s40.judge_unavailable_pct, s40.judge_unavailable_over_5pct]).toEqual([2, 5, false]);
  });

  it("workers: the most alive at once, poses and clips apart, and attempts per poses worker", () => {
    const w = [
      { worker_id: 'w-1', started_at: T(0), ended_at: T(100), last_seen_at: T(100), attempts_done: 6 },
      { worker_id: 'w-2', started_at: T(10), ended_at: null, last_seen_at: T(50), attempts_done: 3 },
      { worker_id: 'w-3', started_at: T(60), ended_at: null, last_seen_at: null, attempts_done: 0 },
      { worker_id: 'c-1', started_at: T(20), ended_at: T(80), last_seen_at: T(80), attempts_done: 0 },
    ];
    expect(workerStats(w, Date.parse(T(120)))).toEqual({
      poses_workers_started: 3, most_poses_workers_alive: 2, clip_workers_started: 1, most_clip_workers_alive: 1,
      most_workers_alive: 3, attempts_per_poses_worker: 3,
    });
  });

  it('prints numbers and times, never other text from a row', () => {
    const out = printNumbers('t', { a: 1, b: null, c: T(0), d: 'Jane Lifter', e: true });
    expect(out).toBe(`t\n  a: 1\n  b: -\n  c: ${T(0)}\n  d: ?\n  e: true`);
  });

  it("the bandwidth sum: each lifter's downloads times the lifters, cards apart", () => {
    const sizes = { platform: 100, poll: 10, apiSmall: 2, cardPage: 50, story: 1000, loadTotal: 5 };
    const b = bandwidth(sizes, { steady: { lifters: 2, polls: 3 }, cards: { lifters: 3 } });
    expect(b.per).toEqual({ steady: 2 * (10 + 100 + 30), cards: 3 * 1055 });
    expect(b.total).toBe(280 + 3165);
  });

  it("finds her attempt id in the platform page's data, escaped or not, and her Story's path", () => {
    const id = '0b7c8a9e-1d2f-4a3b-9c8d-7e6f5a4b3c2d';
    expect(attemptIdFrom(`self.__next_f.push([1,"...\\"current\\":{\\"id\\":\\"${id}\\",\\"lift\\":\\"squat\\"..."])`)).toBe(id);
    expect(attemptIdFrom(`{"current":{"id":"${id}"}}`)).toBe(id);
    expect(attemptIdFrom('{"current":null}')).toBeNull();
    expect(storyPath('<img src="/api/card/AbC_12-xyz9.png?f=story" alt="">')).toBe('/api/card/AbC_12-xyz9.png?f=story');
    expect(storyPath('<img src="/api/card/AbC_12-xyz9.png?f=post">')).toBeNull();
  });
});
