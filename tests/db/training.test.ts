// Phase 7's training store: one row per set however the saves arrive, and the demo's "Jump to week"
// keeping what she really did.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { sessions, sets } from '../../web/db/schema';
import { finderNext, finderStart, meetPlan } from '../../web/lib/program';
import { checkSet, finishSession, ownJudged, ownSession, parseSet, judgedCount, keepJudgedClip, markClipOfferSwept, offerJudgedClip, staleClipOffers, judgedTarget, jumpToWeek, loadTraining, logSet, planFor, saveJudged, startSession, startTrainingDemo, todayPlace } from '../../web/lib/training';
import { freshDb, URL_ } from './setup';

describe.skipIf(!URL_)('training store', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(6)); });
  afterAll(async () => drop?.());

  it('a set saved twice at once is one row, and a save with no feel keeps the feel (Dec 3)', async () => {
    const l = await startTrainingDemo(db, { cardName: 'Ana' });
    const t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 1, 'A');
    const base = { movement: 'squat', setNo: 1, kind: 'finder' as const, weight: 45, repsTarget: 8, repsDone: 8 };
    await Promise.all([logSet(db, s.id, base), logSet(db, s.id, { ...base, feel: 'easy' }), logSet(db, s.id, base)]);
    const rows = await db.select().from(sets).where(eq(sets.sessionId, s.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ weight: 45, repsDone: 8, feel: 'easy' });
    await logSet(db, s.id, { ...base, repsDone: 6 });
    expect((await db.select().from(sets).where(eq(sets.sessionId, s.id)))[0]).toMatchObject({ repsDone: 6, feel: 'easy' });
  });

  it('"Jump to week 3" keeps her own week 1 session A, moves it back with the block, and fills the rest', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Bo' }, now);
    let t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 1, 'A', now);
    await logSet(db, s.id, { movement: 'bench', setNo: 1, kind: 'finder', weight: 45, repsTarget: 8, repsDone: 8, feel: 'hard' });
    await finishSession(db, s.id, 'none', now);
    t = (await loadTraining(db, l.id))!;
    await jumpToWeek(db, t, 3, now);
    t = (await loadTraining(db, l.id))!;
    expect(t.history.map(h => `${h.week}${h.day}`)).toEqual(['1A', '1B', '1C', '2A', '2B', '2C']);
    const mine = t.rows.find(r => r.id === s.id)!;
    expect(mine.doneAt!.getTime()).toBeLessThan(now.getTime() - 7 * 86_400_000);
    expect(t.setsBySession.get(s.id)!.map(r => [r.movement, r.weight, r.feel])).toEqual([['bench', 45, 'hard']]);
    // today is week 3's session, not a rest day for something done today
    expect(todayPlace(t, now)).toMatchObject({ kind: 'session', week: 3 });
    // a jump back to week 1 starts over
    await jumpToWeek(db, t, 1, now);
    expect(await db.select().from(sessions).where(eq(sessions.lifterId, l.id))).toHaveLength(0);
  });

  it('a judged set says when it raised her cap (5.17): all white over the cap in weeks 2–11 only', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Di' }, now);
    await jumpToWeek(db, (await loadTraining(db, l.id))!, 5, now);
    let t = (await loadTraining(db, l.id))!;
    const cap = meetPlan(t.profile, t.history, t.judged).squat.cap;
    const s = await startSession(db, t, 5, 'A', now);
    const white = (n: number) => Array.from({ length: n }, () => ({ call: 'white' as const, reason: null }));
    const up = await saveJudged(db, l.id, s.id, { movement: 'squat', weight: cap + 20, lights: white(3) });
    expect(up).toMatchObject({ allWhite: true, raised: true });
    expect(up.cap).toBeGreaterThan(cap);
    // the same weight again: no higher
    expect(await saveJudged(db, l.id, s.id, { movement: 'squat', weight: cap + 20, lights: white(3) })).toMatchObject({ raised: false });
    // a red rep never raises it
    const red = [...white(2), { call: 'red' as const, reason: 'depth' }];
    expect(await saveJudged(db, l.id, s.id, { movement: 'squat', weight: cap + 60, lights: red })).toMatchObject({ allWhite: false, raised: false, cap: null });
    // week 12: no "You can lift up to" line
    await jumpToWeek(db, (t = (await loadTraining(db, l.id))!), 12, now);
    t = (await loadTraining(db, l.id))!;
    const s12 = await startSession(db, t, 12, 'A', now);
    expect(await saveJudged(db, l.id, s12.id, { movement: 'squat', weight: cap + 200, lights: white(3) })).toMatchObject({ raised: false });
  });

  it('"Jump to week 12" lands on the demo meet\'s caps and openers (5.36, ruled Dec 3), both divisions', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    for (const [division, caps, openers] of [['barbell', [115, 75, 135], [100, 65, 120]], ['home', [12, 12, 12], [10, 10, 10]]] as const) {
      const l = await startTrainingDemo(db, { cardName: 'Cy', division }, now);
      await jumpToWeek(db, (await loadTraining(db, l.id))!, 12, now);
      const t = (await loadTraining(db, l.id))!;
      const plan = meetPlan(t.profile, t.history, t.judged);
      expect([plan.squat.cap, plan.bench.cap, plan.deadlift.cap]).toEqual(caps);
      expect([plan.squat.opener, plan.bench.opener, plan.deadlift.opener]).toEqual(openers);
    }
  });
  it('the server sets the weight from the program, never the phone (NerdCider, phase 7, item 1)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Bo' }, now);
    await jumpToWeek(db, (await loadTraining(db, l.id))!, 5, now);
    let t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 5, 'A', now);
    t = (await loadTraining(db, l.id))!;
    const row = t.rows.find(r => r.id === s.id)!;
    const squat = planFor(t, row)!.moves.find(m => m.movement === 'squat')!;
    const want = squat.sets.at(-1)!.weight;
    // the judged set: today's judged lift at its last set's weight; anything else is refused
    expect(judgedTarget(t, row, 'squat')).toEqual({ movement: 'squat', weight: want, most: squat.sets.at(-1)!.reps });
    expect(judgedTarget(t, row, 'zz_not_a_lift')).toBeNull();
    expect(judgedTarget(t, row, 'bench')).toBeNull();
    // a logged set: a made-up 2000 becomes the plan's weight; past the plan, another kind or movement: refused
    const set = { movement: 'squat', setNo: 1, kind: squat.sets[0].kind, weight: 2000, repsTarget: 50, repsDone: 50 };
    expect(checkSet(t, row, set)).toMatchObject({ weight: squat.sets[0].weight, repsTarget: squat.sets[0].reps, repsDone: squat.sets[0].reps });
    expect(checkSet(t, row, { ...set, setNo: squat.sets.length + 1 })).toBeNull();
    expect(checkSet(t, row, { ...set, kind: 'finder' })).toBeNull();
    expect(checkSet(t, row, { ...set, movement: 'zz_not_a_lift' })).toBeNull();
  });

  it('a finder set\'s weight is the finder\'s from her answers this session (item 1)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Cid' }, now);
    let t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 1, 'A', now);
    t = (await loadTraining(db, l.id))!;
    const row = t.rows.find(r => r.id === s.id)!;
    const start = planFor(t, row)!.moves.find(m => m.movement === 'squat')!.sets[0].weight;
    const f = { movement: 'squat', setNo: 1, kind: 'finder' as const, weight: 999, repsTarget: 8, repsDone: 8, feel: 'easy' as const };
    expect(checkSet(t, row, f)).toMatchObject({ weight: start });
    expect(checkSet(t, row, { ...f, setNo: 2 })).toBeNull(); // no set 1 yet
    await logSet(db, s.id, checkSet(t, row, f)!);
    t = (await loadTraining(db, l.id))!;
    const next = finderNext(t.profile, 'squat', [{ weight: start, feel: 'easy' }]);
    expect(next).not.toBeNull();
    expect(checkSet(t, row, { ...f, setNo: 2, weight: 5 })).toMatchObject({ weight: next });
  });

  it('on the bar, "Too heavy to start" goes back to dumbbells before her first deadlift set, weeks 1–11 (Q6)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Dee' }, now);
    await jumpToWeek(db, (await loadTraining(db, l.id))!, 5, now);
    let t = (await loadTraining(db, l.id))!;
    expect(t.profile.division).toBe('barbell');
    let day: 'A' | 'B' = 'A';
    let s = await startSession(db, t, 5, day, now);
    t = (await loadTraining(db, l.id))!;
    let row = t.rows.find(r => r.id === s.id)!;
    if (!planFor(t, row)!.moves.some(m => m.movement === 'deadlift')) {
      day = 'B'; s = await startSession(db, t, 5, day, now); t = (await loadTraining(db, l.id))!; row = t.rows.find(r => r.id === s.id)!;
    }
    const dl = planFor(t, row)!.moves.find(m => m.movement === 'deadlift')!;
    expect(dl.finder).toBeFalsy();
    const th = { movement: 'deadlift', setNo: 1, kind: 'too_heavy' as const, weight: 3, repsTarget: 8, repsDone: 8 };
    expect(checkSet(t, row, th)).toMatchObject({ weight: dl.sets[0].weight, repsDone: 0 });
    expect(checkSet(t, row, { ...th, setNo: 2 })).toBeNull();
    expect(checkSet(t, row, { ...th, movement: 'squat' })).toBeNull();
    // once a deadlift set is in, it's too late this session
    await logSet(db, s.id, checkSet(t, row, { movement: 'deadlift', setNo: 1, kind: dl.sets[0].kind, weight: null, repsTarget: null, repsDone: 5 })!);
    t = (await loadTraining(db, l.id))!;
    expect(checkSet(t, row, th)).toBeNull();
  });

  it('the bar retry is reached from the dumbbell deadlift, and pulling it puts her deadlift back on the bar (3ad5be0 fail 1)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Fay' }, now);
    await jumpToWeek(db, (await loadTraining(db, l.id))!, 5, now);
    let t = (await loadTraining(db, l.id))!;
    // day B has the deadlift: "Too heavy to start" puts her on dumbbells
    let s = await startSession(db, t, 5, 'B', now);
    t = (await loadTraining(db, l.id))!;
    let row = t.rows.find(r => r.id === s.id)!;
    const th = checkSet(t, row, { movement: 'deadlift', setNo: 1, kind: 'too_heavy', weight: null, repsTarget: null, repsDone: null })!;
    expect(th).not.toBeNull();
    await logSet(db, s.id, th);
    await finishSession(db, s.id, 'none', now);
    // the next deadlift session: the dumbbell deadlift, which offers the bar retry
    t = (await loadTraining(db, l.id))!;
    s = await startSession(db, t, 6, 'B', now);
    t = (await loadTraining(db, l.id))!;
    row = t.rows.find(r => r.id === s.id)!;
    const dbs = planFor(t, row)!.moves.find(m => m.barRetry)!;
    expect(dbs.movement).toBe('db_deadlift');
    expect(dbs.lift).toBeNull();
    const start = finderStart(t.profile, 'deadlift');
    expect(start).toBe(95);
    // the server takes the retry's set at the finder's start, whatever the phone says
    const retry = { movement: 'deadlift', setNo: 1, kind: 'finder' as const, weight: 500, repsTarget: 8, repsDone: 8, feel: 'right' as const };
    expect(checkSet(t, row, retry)).toMatchObject({ weight: 95, repsDone: 8 });
    await logSet(db, s.id, checkSet(t, row, retry)!);
    await finishSession(db, s.id, 'none', now);
    t = (await loadTraining(db, l.id))!;
    s = await startSession(db, t, 7, 'B', now);
    t = (await loadTraining(db, l.id))!;
    row = t.rows.find(r => r.id === s.id)!;
    const dl = planFor(t, row)!.moves.find(m => m.lift === 'deadlift')!;
    expect(dl.movement).toBe('deadlift');
    expect(dl.barRetry).toBeFalsy();
  });

  it('"Too heavy to start" is the deadlift\'s only: a squat or bench finder refuses it (3ad5be0 fail 3)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Gia' }, now);
    let t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 1, 'A', now);
    t = (await loadTraining(db, l.id))!;
    const row = t.rows.find(r => r.id === s.id)!;
    expect(planFor(t, row)!.moves.find(m => m.movement === 'squat')!.finder).toBe(true);
    for (const movement of ['squat', 'bench'])
      expect(checkSet(t, row, { movement, setNo: 1, kind: 'too_heavy', weight: null, repsTarget: null, repsDone: null })).toBeNull();
  });

  it('crafted input is refused before the database: fractional reps, ids of dashes (3ad5be0 fail 2)', async () => {
    const base = { movement: 'squat', setNo: 1, kind: 'work' };
    expect(parseSet({ ...base, repsDone: 2.5 })).toBeNull();
    expect(parseSet({ ...base, repsTarget: 0.5 })).toBeNull();
    expect(parseSet({ ...base, setNo: 1.5 })).toBeNull();
    expect(parseSet({ ...base, repsDone: 5 })).toMatchObject({ repsDone: 5 });
    expect(parseSet({ ...base, repsDone: null })).toMatchObject({ repsDone: null });
    expect(parseSet({ ...base, weight: 62.5 })).toMatchObject({ weight: 62.5 });
    const l = await startTrainingDemo(db, { cardName: 'Hal' });
    const dashes = '-'.repeat(36);
    expect(await ownSession(db, l.id, dashes)).toBeNull();
    expect(await ownSession(db, l.id, 'g'.repeat(8) + '-0000-0000-0000-000000000000')).toBeNull();
    expect(await ownJudged(db, l.id, '00000000-0000-0000-0000-000000000000', dashes)).toBeNull();
  });

  it('two "Start session" taps at once open one session (item 3)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Dee' }, now);
    const t = (await loadTraining(db, l.id))!;
    const [a, b, c] = await Promise.all([startSession(db, t, 1, 'A', now), startSession(db, t, 1, 'A', now), startSession(db, t, 1, 'A', now)]);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(await db.select().from(sessions).where(eq(sessions.lifterId, l.id))).toHaveLength(1);
  });

  it('a clip link that runs out with no clip_done is found by the sweep; a kept one isn\'t (item 2)', async () => {
    const now = new Date('2026-12-03T20:00:00Z');
    const l = await startTrainingDemo(db, { cardName: 'Eve' }, now);
    await jumpToWeek(db, (await loadTraining(db, l.id))!, 5, now);
    const t = (await loadTraining(db, l.id))!;
    const s = await startSession(db, t, 5, 'A', now);
    const white = [{ call: 'white' as const, reason: null }];
    const a = await saveJudged(db, l.id, s.id, { movement: 'squat', weight: 100, lights: white });
    const b = await saveJudged(db, l.id, s.id, { movement: 'squat', weight: 100, lights: white });
    expect(await judgedCount(db, s.id)).toBe(2);
    await offerJudgedClip(db, a.id, now);
    await offerJudgedClip(db, b.id, now);
    await keepJudgedClip(db, b.id, 'training/x/b.webm');
    const mine = async (at: Date) => (await staleClipOffers(db, at, 600, 1000)).filter(x => x.lifterId === l.id).map(x => x.id);
    expect(await mine(new Date(now.getTime() + 60_000))).toEqual([]); // the link's still good
    expect(await mine(new Date(now.getTime() + 16 * 60_000))).toEqual([a.id]);
    await markClipOfferSwept(db, a.id);
    expect(await mine(new Date(now.getTime() + 16 * 60_000))).toEqual([]);
  });
});
