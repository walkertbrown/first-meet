// /ops (2.4, 5.39) on Postgres. Which attempts count (2.2, item 94): lights, calls and referees count real meets
// only; the phone's lines count every real phone's filming, demo and test meets included, never a sample; the
// server's lines count every run. DEMO also has its own counts (5.36).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, events, judgeQueue, judgeWorkers, lifters, meets } from '../../web/db/schema';
import { benchRows, commitsDiffer, errorText, failedOf, feedRows, latestJudgeCommit, opsNumbers, opsSections, poseRunRows, uploadRows, type OpsNumbers } from '../../web/lib/ops';
import { freshDb, URL_ } from './setup';

const BUDGETS = { runStartsPerMin: 10, cpuPerMin: 4, workersMax: 30 };

describe.skipIf(!URL_)('/ops numbers', () => {
  let db: Db, drop: () => Promise<void>;
  let n: OpsNumbers;

  beforeAll(async () => {
    ({ db, drop } = await freshDb(4));
    const [real] = await db.insert(meets).values({ slug: 'm1', name: 'Meet 1', kind: 'real', status: 'open' }).returning();
    const [demo] = await db.insert(meets).values({ slug: 'demo', name: 'Demo', kind: 'demo', status: 'open' }).returning();
    const [test] = await db.insert(meets).values({ slug: 'test', name: 'Test', kind: 'test', status: 'open' }).returning();
    const mk = async (meetId: string, status: string, isDemo = false, isSampleClip = false) => {
      const [l] = await db.insert(lifters).values({ cardName: 'L', isDemo }).returning();
      const [a] = await db.insert(attempts).values({ lifterId: l.id, meetId, lift: 'squat', number: 1, weight: 100, status: status as never, isSampleClip }).returning();
      return a.id;
    };
    // real: two waiting (one 5 minutes old), one close call; demo: one waiting, two close calls
    const q1 = await mk(real.id, 'queued'), q2 = await mk(real.id, 'queued');
    await mk(real.id, 'close_call');
    const dq = await mk(demo.id, 'queued', true);
    await mk(demo.id, 'close_call', true); await mk(demo.id, 'close_call', true);
    // a call at the test meet and a sample's call are never a real close call
    await mk(test.id, 'close_call'); await mk(real.id, 'close_call', false, true);
    await db.insert(judgeQueue).values([
      { attemptId: q1, kind: 'poses', enqueuedAt: sql`now() - interval '5 minutes'` as never },
      { attemptId: q2, kind: 'poses' },
      { attemptId: dq, kind: 'poses', enqueuedAt: sql`now() - interval '30 minutes'` as never },
      { attemptId: q2, kind: 'clip' },
    ]);
    // a real attempt judged in 20 s and 40 s, a demo one in 8 s, one real yesterday-ish (in 24 h, not 15 min)
    const judged = await mk(real.id, 'judged'), djudged = await mk(demo.id, 'judged', true);
    await db.insert(events).values([
      { kind: 'judged', attemptId: judged, detail: { upload_to_lights_s: 20, pose_secs: 6, commit: 'aaaaaaa1111' } },
      { kind: 'judged', attemptId: judged, detail: { upload_to_lights_s: 40, pose_secs: 10 } },
      { kind: 'judged', attemptId: judged, detail: { upload_to_lights_s: 100 }, at: sql`now() - interval '3 hours'` as never },
      { kind: 'judged', attemptId: djudged, detail: { upload_to_lights_s: 8, demo: true } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'iPhone', poseMs: 3000 } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'iPhone', poseMs: 5000 } },
      // pose run per frame (2.4): only posts with frames count; Pixel 300, 200 and 250 ms a frame, iPhone 150
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'iPhone', poseMs: 1500, frames: 10 } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'Pixel', poseMs: 3000, frames: 10 } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'Pixel', poseMs: 2000, frames: 10 } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'Pixel', poseMs: 5000, frames: 20 } },
      { kind: 'phone_judge_time', detail: { source: 'camera', device: 'Pixel', poseMs: 1000, frames: 0 } },
      // a sample isn't filmed on her phone: never in the phone's lines
      { kind: 'phone_judge_time', detail: { source: 'sample', device: 'iPhone', poseMs: 9000, frames: 10 } },
      { kind: 'phone_judge_time', detail: { source: 'sample', device: 'Galaxy', poseMs: 9000, frames: 10 } },
      { kind: 'run_start' }, { kind: 'run_start' },
      { kind: 'run_start', at: sql`now() - interval '10 minutes'` as never },
      { kind: 'run_start_failed', detail: { status: 429, error: 'Too many requests' } },
      { kind: 'worker_failed', detail: { worker_id: 'w9', status: 'failed' } },
      { kind: 'requeued', attemptId: q1 },
      { kind: 'close_call', attemptId: q2, detail: { reason: 'judge_unavailable', why: 'no worker' } },
      { kind: 'close_call', attemptId: q2, detail: { reason: 'depth' } },
      { kind: 'demo_run', detail: { lifter_id: 'x' } }, { kind: 'demo_run', detail: { lifter_id: 'y' } },
      // stuck bar tracks (5.39, item 108): q1's bench stuck twice in 7 days counts once; none stuck, and 8 days old, never
      { kind: 'close_call', attemptId: q1, detail: { reason: 'bench_referee', stuck: 1 } },
      { kind: 'close_call', attemptId: q1, detail: { reason: 'bench_referee', stuck: 2 } },
      { kind: 'close_call', attemptId: judged, detail: { reason: 'bench_referee', stuck: 0 } },
      { kind: 'close_call', attemptId: djudged, detail: { reason: 'bench_referee', stuck: 1 }, at: sql`now() - interval '8 days'` as never },
    ]);
    // uploads (2.4): Chrome tried 3, one refused by the server (its device from its upload); Safari
    // tried 1 and the phone turned one down before it began; one from two days ago doesn't count
    // u2 is at the test meet and u3 at the demo: a real phone's upload all the same. A sample's never counts.
    const [u1, u2, u3, u4] = [await mk(real.id, 'judged'), await mk(test.id, 'judged'), await mk(demo.id, 'judged', true), await mk(real.id, 'judged')];
    const us = await mk(demo.id, 'judged', true, true);
    const chrome = 'Chrome 142 · Android 15 Pixel 8', safari = 'Safari 18 · iPhone; CPU iPhone OS 18_1 like Mac OS X';
    await db.insert(events).values([
      { kind: 'upload_started', attemptId: u1, detail: { device: chrome } },
      { kind: 'upload_refused', attemptId: u1, detail: { why: 'too big' } },
      { kind: 'upload_started', attemptId: u2, detail: { device: chrome } },
      { kind: 'upload_started', attemptId: u3, detail: { device: chrome } },
      { kind: 'upload_started', attemptId: u4, detail: { device: safari } },
      { kind: 'upload_failed', attemptId: u4, detail: { device: safari, error: 'clip too big', before_start: true } },
      { kind: 'upload_started', attemptId: u4, detail: { device: safari }, at: sql`now() - interval '2 days'` as never },
      { kind: 'upload_started', attemptId: us, detail: { device: chrome } },
      { kind: 'upload_failed', attemptId: us, detail: { device: chrome, error: 'x' } },
    ]);
    await db.insert(judgeWorkers).values([
      { workerId: 'w1', attemptsDone: 3, commit: 'bbbbbbb2222' },
      { workerId: 'w2', attemptsDone: 1, endedAt: sql`now()` as never },
    ]);
    n = await opsNumbers(db, BUDGETS, 'ccccccc3333');
  });
  afterAll(async () => drop?.());

  it('QUEUE: the server\'s queue counts every run waiting for poses, the demo included; close calls are real meets only', () => {
    expect(n.queue.waiting).toBe(3);
    expect(n.queue.oldestS).toBeGreaterThanOrEqual(1799);
    expect(n.queue.oldestS).toBeLessThan(1900);
    expect(n.queue.closeCalls).toBe(1);
  });

  it('SPEED: upload to lights over 15 minutes and 24 hours, every run; pose time; phone judge time by device, never a sample', () => {
    expect(n.speed.lights15m).toEqual({ median: 20, p95: 38, n: 3 });
    expect(n.speed.lights24h.n).toBe(4);
    expect(n.speed.lights24h.median).toBe(30);
    expect(n.speed.poseSecsMedian).toBe(8);
    expect(n.speed.phoneByDevice).toEqual([{ device: 'Pixel', medianMs: 2500, clips: 4 }, { device: 'iPhone', medianMs: 3000, clips: 3 }]);
  });

  it('SPEED: pose run per frame, median by device, "over" past 220 ms', () => {
    expect(n.speed.poseRunByDevice).toEqual([{ device: 'Pixel', medianMs: 250, clips: 3 }, { device: 'iPhone', medianMs: 150, clips: 1 }]);
    const rows = opsSections(n, BUDGETS).find(x => x.eyebrow === 'SPEED')!.rows;
    expect(rows.filter(r => r.label.startsWith('Pose run per frame'))).toEqual([
      { label: 'Pose run per frame · Pixel (3 clips)', value: '250 ms', over: true },
      { label: 'Pose run per frame · iPhone (1 clip)', value: '150 ms', over: false },
    ]);
  });

  it('RENDER: live workers, starts, failures, leases, 429s and attempts per worker', () => {
    expect(n.render).toMatchObject({ workersLive: 1, startedHour: 3, startsHour: 3, startsLastMin: 2, failedHour: 2, requeuedHour: 1, http429Hour: 1 });
    expect(n.render.attemptsPerWorker).toBe(2);
  });

  it('MEET counts real lifters on the platform; DEMO has its own counts', () => {
    expect(n.meet.onPlatform).toBe(2);
    expect(n.demo).toMatchObject({ runsToday: 2, waiting: 1, closeCalls: 2, onPlatform: 1, lights15mMedian: 8 });
    expect(n.demo.runsLimit).toBeGreaterThan(0);
  });

  it('errors: run starts, workers, leases and judge-unavailable close calls, newest first, never other close calls', () => {
    expect(n.errors.map(e => e.kind)).toEqual(['close_call', 'requeued', 'worker_failed', 'run_start_failed']);
    expect(n.errors[0].text).toBe("Close call, the judge couldn't run: no worker");
    expect(n.errors[3].text).toBe('Run start failed (429): Too many requests');
    expect(n.errors[1].attemptId).toBeTruthy();
  });

  it('ERRORS: stuck bar tracks, bench attempts in the last 7 days whose track stuck (5.39, item 108)', () => {
    expect(n.stuckTracks).toBe(1);
  });

  it('commits: the web one passed in and the judge\'s newest, both shortened', () => {
    expect(n.commits.web).toBe('ccccccc');
    expect(['aaaaaaa', 'bbbbbbb']).toContain(n.commits.judge);
    expect(commitsDiffer(n.commits)).toBe(true);
  });

  it('latestJudgeCommit: the judge\'s newest commit, with that result\'s time, for /healthz (2.1)', async () => {
    const j = await latestJudgeCommit(db);
    expect(j?.commit.slice(0, 7)).toBe(n.commits.judge);
    expect(Number.isNaN(Date.parse(j!.at))).toBe(false);
  });

  it('UPLOADS: failed or refused uploads in 24 h against all uploads, by device, from every real phone and never a sample', () => {
    expect(n.uploads).toEqual([
      { device: 'Chrome 142 · Android 15 Pixel 8', tried: 3, failed: 1 },
      { device: 'Safari 18 · iPhone; CPU iPhone OS 18_1 like Mac OS X', tried: 2, failed: 1 },
    ]);
    const rows = opsSections(n, BUDGETS).find(x => x.eyebrow === 'UPLOADS')!.rows;
    expect(rows).toEqual([
      { label: 'Uploads failed or refused, 24 h', value: '2 of 5 · 40%', over: true },
      { label: 'Failed or refused · Chrome 142 · Android 15 Pixel 8', value: '1 of 3 · 33%', over: true },
      { label: 'Failed or refused · Safari 18 · iPhone; CPU iPhone OS 18_1 like Mac OS X', value: '1 of 2 · 50%', over: true },
    ]);
  });

  it('the sections: QUEUE, SPEED, RENDER, MEET, UPLOADS, BENCH, DEMO, with budgets as "of" values', () => {
    const s = opsSections(n, BUDGETS);
    expect(s.map(x => x.eyebrow)).toEqual(['QUEUE', 'SPEED', 'RENDER', 'MEET', 'UPLOADS', 'BENCH, PHONE AND REFEREES', 'DEMO']);
    const row = (eyebrow: string, label: string) => s.find(x => x.eyebrow === eyebrow)!.rows.find(r => r.label === label)?.value;
    expect(row('QUEUE', 'Waiting')).toBe('3');
    expect(row('QUEUE', 'Oldest')).toBe('30 min');
    expect(row('RENDER', 'Run starts, last minute')).toBe('2 of 10');
    expect(row('RENDER', 'Run starts this hour')).toBe('3 of 600');
    expect(row('RENDER', 'CPU this hour')).toBe('6 of 240');
    expect(row('SPEED', 'Upload to lights, median, 15 min')).toBe('20.0 s');
    expect(row('SPEED', 'Phone judge time · iPhone (3 clips)')).toBe('3.0 s');
    expect(row('DEMO', 'Demo runs today')).toMatch(/^2 of \d+$/);
  });
});

// 2.4, 3.4b: "Bench, phone and referees", on its own schema so its attempts don't touch the counts above
describe.skipIf(!URL_)('/ops bench, phone and referees', () => {
  let db: Db, drop: () => Promise<void>;
  let n: OpsNumbers;

  beforeAll(async () => {
    ({ db, drop } = await freshDb(3));
    const [real] = await db.insert(meets).values({ slug: 'm1', name: 'Meet 1', kind: 'real', status: 'open' }).returning();
    const [demo] = await db.insert(meets).values({ slug: 'demo', name: 'Demo', kind: 'demo', status: 'open' }).returning();
    const [test] = await db.insert(meets).values({ slug: 'test', name: 'Test', kind: 'test', status: 'open' }).returning();
    type Row = { status: string; call?: 'white' | 'red'; shadow?: 'white' | 'red'; referee?: boolean; uploaded?: boolean; sinking?: boolean; lost?: boolean; lift?: 'bench' | 'squat'; home?: boolean; sample?: boolean; name?: string; lifterId?: string; held?: boolean; noPath?: boolean };
    const mk = async (meetId: string, r: Row) => {
      const [l] = r.lifterId ? await db.select().from(lifters).where(eq(lifters.id, r.lifterId))
        : await db.insert(lifters).values({ cardName: r.name ?? 'L', isDemo: meetId === demo.id, division: r.home ? 'home' : 'barbell' }).returning();
      const [a] = await db.insert(attempts).values({
        lifterId: l.id, meetId, lift: r.lift ?? 'bench', number: r.lifterId ? 2 : 1, weight: 60, status: r.status as never,
        call: r.call ?? null, lights: r.call ? [r.call, r.call, r.call] : null,
        shadowLights: r.shadow ? [r.shadow, r.shadow, r.shadow] : null,
        uploadedAt: r.uploaded ? new Date() : null, isSampleClip: !!r.sample,
        measures: { press_while_sinking: !!r.sinking, lost_after_start: !!r.lost, ...(r.referee ? { referee: true } : {}), ...(r.noPath ? { bar_path: 'none' } : {}) },
        // item 109: the frozen-track rule held her Press! back
        ...(r.held ? { commandTimes: { start: 1.1, press: 3.2, press_held: true } as never } : {}),
      }).returning();
      return a.id;
    };
    // decided by referees: agree (white, white), white on a red, red on a white, and a close-call shadow (agrees with neither)
    const agreed = await mk(real.id, { status: 'judged', call: 'white', shadow: 'white', referee: true, uploaded: true, sinking: true });
    const whiteOnRed = await mk(real.id, { status: 'judged', call: 'red', shadow: 'white', referee: true, uploaded: true, lost: true });
    await mk(real.id, { status: 'judged', call: 'white', shadow: 'red', referee: true, uploaded: true, held: true });
    await mk(real.id, { status: 'judged', call: 'red', referee: true, uploaded: true });
    // waiting for a referee: filmed, not decided
    // item 110: no usable bar path from the phone (and on the test meet below; never the sample's or a Home press set's)
    const noPath = await mk(real.id, { status: 'close_call', uploaded: true, noPath: true });
    // no Start! twice, still declared
    const voided = await mk(real.id, { status: 'declared', name: 'Ana' });
    // a squat with a void doesn't count
    const squat = await mk(real.id, { status: 'declared', lift: 'squat' });
    // item 94: the demo and test meets' benches were filmed on a real phone, so they count in the tracker's three
    // rates, never in the referee lines. A sample never counts.
    const d = await mk(demo.id, { status: 'judged', call: 'red', shadow: 'white', referee: true, uploaded: true, sinking: true, lost: true, held: true });
    const t1 = await mk(test.id, { status: 'judged', call: 'red', shadow: 'white', referee: true, uploaded: true, sinking: true, noPath: true });
    const s = await mk(demo.id, { status: 'judged', call: 'white', shadow: 'red', referee: true, uploaded: true, sinking: true, lost: true, sample: true, held: true, noPath: true });
    // F-C, F-D: Home press sets (lift 'bench' on Home, 3.4c) are never bench rows; they make their own line.
    // Judged by the phone; a referee's red on a phone close call; one waiting; one still declared with a void; a demo one.
    await mk(real.id, { status: 'judged', call: 'white', home: true, uploaded: true, sinking: true, held: true });
    await mk(real.id, { status: 'judged', call: 'red', shadow: 'white', referee: true, home: true, uploaded: true, lost: true });
    const homeCc = await mk(real.id, { status: 'close_call', home: true, uploaded: true, noPath: true });
    const pressVoid = await mk(real.id, { status: 'declared', home: true });
    await mk(demo.id, { status: 'close_call', home: true, uploaded: true });
    await mk(test.id, { status: 'close_call', home: true, uploaded: true });
    await db.insert(events).values([
      { kind: 'lost_bar_void', attemptId: s, detail: { lift: 'bench', why: 'no_start' } },
      { kind: 'lost_bar_void', attemptId: pressVoid, detail: { lift: 'bench', why: 'no_start' } },
      { kind: 'lost_bar_void', attemptId: voided, detail: { lift: 'bench', why: 'no_start' } },
      { kind: 'lost_bar_void', attemptId: voided, detail: { lift: 'bench', why: 'no_start' } },
      { kind: 'lost_bar_void', attemptId: d, detail: { lift: 'bench', why: 'no_start' } },
      { kind: 'turned_void', attemptId: squat, detail: { lift: 'squat' } },
    ]);
    // item 114: how bar_path was fed, by device: the real meet's, the demo's and the test meet's, never the sample's
    // or a Home press set's
    const ip = 'Safari 26 · iOS 26 iPhone', px = 'Chrome 142 · Android 16 Pixel 9';
    const fed = (attemptId: string, device: string, cadence: string, frames: number, skipped: number) =>
      ({ kind: 'bar_path_sent', attemptId, detail: { cadence, device, points: frames, frames, skipped, fell_back: cadence === 'refresh' } });
    await db.insert(events).values([
      fed(agreed, ip, 'frame', 900, 100), fed(whiteOnRed, ip, 'frame', 450, 0), fed(d, ip, 'refresh', 0, 0),
      { kind: 'bar_cadence_fallback', attemptId: d, detail: { device: ip } },
      fed(t1, px, 'frame', 600, 0),
      fed(s, px, 'refresh', 0, 0), { kind: 'bar_cadence_fallback', attemptId: s, detail: { device: px } },
      fed(homeCc, px, 'refresh', 0, 0), { kind: 'bar_cadence_fallback', attemptId: homeCc, detail: { device: px } },
    ]);
    void noPath;
    // item 111's by-lifter list: Bea voided once on each of two attempts in the meet (listed, 2); Cy once (never);
    // a demo lifter twice (listed: the demo's bench is filmed on a real phone); a sample's twice and a Home press
    // set's twice (never)
    const bea1 = await mk(real.id, { status: 'declared', name: 'Bea' });
    const bea = (await db.select().from(attempts).where(eq(attempts.id, bea1)))[0].lifterId;
    const bea2 = await mk(real.id, { status: 'declared', lifterId: bea });
    const cy = await mk(real.id, { status: 'declared', name: 'Cy' });
    const dee = await mk(demo.id, { status: 'declared', name: 'Dee' });
    const v = (attemptId: string, why = 'no_start_5s') => ({ kind: 'lost_bar_void', attemptId, detail: { lift: 'bench', why, n: 1 } });
    await db.insert(events).values([v(bea1), v(cy), v(dee, 'stuck'), v(s), v(pressVoid)]);
    await new Promise(r => setTimeout(r, 5));
    await db.insert(events).values([v(bea2, 'low_score'), v(dee, 'stuck')]);
    n = await opsNumbers(db, BUDGETS, null);
  });
  afterAll(async () => drop?.());

  it('lists each lifter with No Start! twice or more in a meet, by meet and name, with her count, under the counts', () => {
    expect(new Set(n.bench.noStartTwice.map(x => JSON.stringify(x)))).toEqual(new Set([
      { meet: 'Meet 1', name: 'Ana', voids: 2, whys: ['no_start', 'no_start'] }, { meet: 'Meet 1', name: 'Bea', voids: 2, whys: ['no_start_5s', 'low_score'] },
      { meet: 'Demo', name: 'Dee', voids: 2, whys: ['stuck', 'stuck'] },
    ].map(x => JSON.stringify(x))));
    const rows = opsSections(n, BUDGETS).find(x => x.eyebrow === 'BENCH, PHONE AND REFEREES')!.rows;
    const at = rows.findIndex(r => r.label === 'No Start! twice or more in a meet');
    expect(at).toBe(rows.length - 4);
    expect(rows[at].value).toBe('3');
    expect(rows.slice(at + 1).map(r => r.label).sort()).toEqual(['Demo · Dee', 'Meet 1 · Ana', 'Meet 1 · Bea']);
    expect(Object.fromEntries(rows.slice(at + 1).map(r => [r.label, r.value]))).toEqual({
      'Meet 1 · Ana': '2 · 2 no_start', 'Meet 1 · Bea': '2 · 1 no_start_5s, 1 low_score', 'Demo · Dee': '2 · 2 stuck',
    });
  });

  it('compares the bar\'s call with the referees\' on decided real meet bench attempts, and counts the bench going wrong over every real phone\'s filming', () => {
    // filmings: 5 real + demo + test uploaded, and 2 real + 1 demo no-Start! voids, and the list's 3 real + 2 demo;
    // never the sample's or the Home press set's
    const { noStartTwice, feed, ...counts } = n.bench;
    expect(noStartTwice).toHaveLength(3);
    expect(counts).toEqual({ decided: 4, agree: 1, whiteOnRed: 1, redOnWhite: 1, filmings: 15, pressWhileSinking: 3, lostAfterStart: 2, noStartVoids: 8, pressHeld: 2, noBarPath: 2, homePressSets: 3, homePressReferee: 2 });
    expect(feed).toEqual([
      { device: 'Safari 26 · iOS 26 iPhone', frame: 2, refresh: 1, frames: 1350, skipped: 100, fallbacks: 1 },
      { device: 'Chrome 142 · Android 16 Pixel 9', frame: 1, refresh: 0, frames: 600, skipped: 0, fallbacks: 0 },
    ]);
    expect(opsSections(n, BUDGETS).find(x => x.eyebrow === 'BENCH, PHONE AND REFEREES')!.rows.slice(0, 12)).toEqual([
      { label: 'Decided', value: '4' },
      { label: 'Agree', value: '1' },
      { label: 'White on a red', value: '1' },
      { label: 'Red on a white', value: '1' },
      { label: 'Press! while sinking', value: '3 of 15 · 20%' },
      { label: 'Lost the bar after Start!', value: '2 of 15 · 13%' },
      { label: 'No Start!, filmed again', value: '8 of 15 · 53%' },
      { label: 'No bar path from the phone', value: '2 of 15 · 13%' },
      // item 109: a real meet's and the demo's, never the sample's or a Home press set's
      { label: 'Press! held for a frozen track', value: '2 of 15 · 13%' },
      { label: 'Home press sets to a referee', value: '67%' },
      { label: 'Bar path fed · Safari 26 · iOS 26 iPhone', value: '2 frame, 1 refresh · 6.9% skipped · 1 fallback' },
      { label: 'Bar path fed · Chrome 142 · Android 16 Pixel 9', value: '1 frame, 0 refresh · 0% skipped · 0 fallbacks' },
    ]);
  });

  it('no phone judge times yet: one pose run row with a dash', () => {
    expect(n.speed.poseRunByDevice).toEqual([]);
    expect(opsSections(n, BUDGETS).find(x => x.eyebrow === 'SPEED')!.rows.find(r => r.label === 'Pose run per frame')?.value).toBe('—');
  });
});

describe('ops words', () => {
  it('uploadRows: none yet, and the share; "over" past 5%', () => {
    expect(uploadRows([])).toEqual([{ label: 'Uploads failed or refused, 24 h', value: '0 of 0', over: false }]);
    expect(uploadRows([{ device: 'X', tried: 20, failed: 1 }])[1]).toEqual({ label: 'Failed or refused · X', value: '1 of 20 · 5%', over: false });
    expect(uploadRows([{ device: 'X', tried: 19, failed: 1 }])[1].over).toBe(true);
    expect(failedOf(1, 40)).toBe('1 of 40 · 3%');
  });
  it('poseRunRows: 220 ms is on the line, 221 is over', () => {
    expect(poseRunRows([{ device: 'A', medianMs: 220, clips: 20 }, { device: 'B', medianMs: 220.6, clips: 2 }])).toEqual([
      { label: 'Pose run per frame · A (20 clips)', value: '220 ms', over: false },
      { label: 'Pose run per frame · B (2 clips)', value: '221 ms', over: true },
    ]);
  });
  it('benchRows with nothing yet', () => {
    expect(benchRows({ decided: 0, agree: 0, whiteOnRed: 0, redOnWhite: 0, filmings: 0, pressWhileSinking: 0, lostAfterStart: 0, noStartVoids: 0, pressHeld: 0, noBarPath: 0, feed: [], homePressSets: 0, homePressReferee: 0, noStartTwice: [] }).map(r => r.value))
      .toEqual(['0', '0', '0', '0', '0 of 0', '0 of 0', '0 of 0', '0 of 0', '0 of 0', '—', '—', '—']);
    expect(feedRows([{ device: 'X', frame: 0, refresh: 2, frames: 0, skipped: 0, fallbacks: 2 }])).toEqual([{ label: 'Bar path fed · X', value: '0 frame, 2 refresh · — skipped · 2 fallbacks' }]);
  });
  it('commitsDiffer only when both commits are known and differ', () => {
    expect(commitsDiffer({ web: 'abc1234', judge: 'abc1234' })).toBe(false);
    expect(commitsDiffer({ web: 'abc1234', judge: null })).toBe(false);
    expect(commitsDiffer({ web: null, judge: 'abc1234' })).toBe(false);
    expect(commitsDiffer({ web: 'abc1234', judge: 'def5678' })).toBe(true);
  });
  it('errorText', () => {
    expect(errorText('worker_failed', { worker_id: 'w1', status: 'crashed' })).toBe('Worker w1 ended without asking for work (crashed)');
    expect(errorText('requeued', null)).toBe('A lease ran out; the attempt went back in the queue');
    expect(errorText('error', { message: 'boom' })).toBe('boom');
    expect(errorText('error', null)).toBe('error');
  });
});
