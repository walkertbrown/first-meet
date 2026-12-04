// Phase 7's training store: one row per set however the saves arrive, and the demo's "Jump to week"
// keeping what she really did.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { sessions, sets } from '../../web/db/schema';
import { meetPlan } from '../../web/lib/program';
import { finishSession, jumpToWeek, loadTraining, logSet, startSession, startTrainingDemo, todayPlace } from '../../web/lib/training';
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
});
