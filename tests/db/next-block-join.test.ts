// The next block (plan 5.32): the card shows from the Monday after her meet, with "Join <meet> · $59",
// "Included in your year" (season pass) or "Free" (a credit). Joining carries her working weights over
// at 90% with no finder in week 1, and her best judged lift as her cap until she sets a new one. Paying
// goes through activateCheckout, which finds her by email and carries her over the same way.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, flights, lifters, meets, sessions, sets } from '../../web/db/schema';
import { activateCheckout } from '../../web/lib/join';
import { lifterCaps } from '../../web/lib/meet-flow';
import { ensureRealMeets } from '../../web/lib/next-block';
import { markNextBlockCheckout, nextBlockFor, startNextBlock } from '../../web/lib/next-block-join';
import { loadTraining, todayPlace } from '../../web/lib/training';
import { freshDb, URL_ } from './setup';

const SUNDAY_AFTER = new Date('2027-02-28T17:00:00Z');
const MONDAY_AFTER = new Date('2027-03-01T15:00:00Z');

describe.skipIf(!URL_)('the next block (5.32)', () => {
  let db: Db, drop: () => Promise<void>;
  let winter: typeof meets.$inferSelect, spring: typeof meets.$inferSelect;
  beforeAll(async () => {
    ({ db, drop } = await freshDb(4));
    await ensureRealMeets(db);
    [winter] = await db.select().from(meets).where(eq(meets.slug, 'winter-2027'));
    [spring] = await db.select().from(meets).where(eq(meets.slug, 'spring-2027'));
  });
  afterAll(async () => drop?.());

  /** A Winter lifter: squat found at 150 in week 1 and still 150 in week 5, and a good 185 squat at the meet. */
  async function winterLifter(extra: Partial<typeof lifters.$inferInsert> = {}) {
    const [f] = await db.insert(flights).values({ meetId: winter.id, division: 'barbell', number: 1, blockStart: '2026-12-07' }).returning();
    const [l] = await db.insert(lifters).values({
      cardName: 'Dana Ruiz', division: 'barbell', units: 'lb', barWeight: 45, meetId: winter.id, flightId: f.id, blockStart: '2026-12-07',
      email: `dana-${randomBytes(4).toString('hex')}@example.com`, paidMeetIds: [winter.id], ...extra,
    }).returning();
    const done = async (week: number, day: 'A' | 'B' | 'C', at: string, rows: (typeof sets.$inferInsert)[]) => {
      const [s] = await db.insert(sessions).values({ lifterId: l.id, week, day, startedAt: new Date(at), doneAt: new Date(at), hurt: 'none' }).returning();
      await db.insert(sets).values(rows.map(r => ({ ...r, sessionId: s.id })));
    };
    await done(1, 'A', '2026-12-07T23:00:00Z', [
      { sessionId: '', movement: 'squat', setNo: 1, kind: 'finder', weight: 150, repsTarget: 8, repsDone: 8, feel: 'right' },
      { sessionId: '', movement: 'squat', setNo: 2, kind: 'finder', weight: 170, repsTarget: 8, repsDone: 8, feel: 'hard' },
    ]);
    await done(5, 'A', '2027-01-04T23:00:00Z', [
      { sessionId: '', movement: 'squat', setNo: 1, kind: 'work', weight: 150, repsTarget: 5, repsDone: 5, feel: 'hard' },
    ]);
    // a session opened and never finished
    await db.insert(sessions).values({ lifterId: l.id, week: 11, day: 'A', startedAt: new Date('2027-02-15T23:00:00Z') });
    await db.insert(attempts).values({ lifterId: l.id, meetId: winter.id, lift: 'squat', number: 2, weight: 185, status: 'judged', call: 'white', judgedAt: new Date('2027-02-26T15:00:00Z') } as typeof attempts.$inferInsert);
    return l;
  }

  it('shows from the Monday after her meet, not before; names the next meet and its price', async () => {
    const l = await winterLifter();
    expect(await nextBlockFor(db, l, SUNDAY_AFTER)).toBeNull();
    const n = await nextBlockFor(db, l, MONDAY_AFTER);
    expect(n).toMatchObject({ how: 'pay', title: 'Your next block starts Monday, March 1.', body: 'Your openers start where this meet ended.', primary: 'Join Spring 2027 · $59' });
    expect(n!.offer.meet.id).toBe(spring.id);
    // a season pass covers it; a credit makes it free
    expect((await nextBlockFor(db, { ...l, seasonPassUntil: '2027-12-01' }, MONDAY_AFTER))!.primary).toBe('Included in your year');
    expect((await nextBlockFor(db, { ...l, freeEntryCredit: true }, MONDAY_AFTER))!.primary).toBe('Free');
    // a demo lifter: once her demo meet is done, the usual join
    expect(await nextBlockFor(db, { ...l, isDemo: true }, MONDAY_AFTER)).toBeNull();
    expect((await nextBlockFor(db, { ...l, isDemo: true }, MONDAY_AFTER, true))!.how).toBe('demo');
  });

  it('a credit: she’s in Spring now, the credit used; weights at 90% with no finder, her 185 the cap; the old block left behind', async () => {
    const l = await winterLifter({ freeEntryCredit: true });
    const n = (await nextBlockFor(db, l, MONDAY_AFTER))!;
    const row = (await startNextBlock(db, l, n.offer, 'credit', MONDAY_AFTER))!;
    expect(row).toMatchObject({ meetId: spring.id, blockStart: '2027-03-01', freeEntryCredit: false });
    expect(row.paidMeetIds).toEqual([winter.id, spring.id]);
    const [f] = await db.select().from(flights).where(eq(flights.id, row.flightId!));
    expect(f).toMatchObject({ meetId: spring.id, division: 'barbell', blockStart: '2027-03-01' });
    expect(row.carry!.lifts.squat).toMatchObject({ weight: 135, dumbbells: false }); // 90% of 150
    expect(row.carry!.lifts.bench).toBeUndefined(); // never found: its finder runs
    expect(row.carry!.caps.squat!.cap).toBe(185);
    // the open session from Winter is gone; the done ones stay, but not in this block
    expect(await db.select().from(sessions).where(eq(sessions.lifterId, l.id))).toHaveLength(2);
    const t = (await loadTraining(db, l.id))!;
    expect(t.rows).toHaveLength(0);
    const place = todayPlace(t, MONDAY_AFTER);
    expect(place.kind).toBe('session');
    if (place.kind !== 'session') return;
    expect(place.week).toBe(1);
    const squat = place.plan.moves.find(m => m.movement === 'squat')!;
    expect(squat.finder).toBeFalsy();
    expect(squat.sets.every(s => s.kind === 'work' && s.weight !== null && s.weight >= 135)).toBe(true);
    expect(place.plan.moves.find(m => m.movement === 'bench')!.finder).toBe(true);
    const caps = await lifterCaps(db, row);
    expect(caps.squat).toMatchObject({ cap: 185, judged: true });
    // a second tap changes nothing; the card is gone
    expect((await startNextBlock(db, row, n.offer, 'credit', MONDAY_AFTER))!.carry).toEqual(row.carry);
    expect(await nextBlockFor(db, row, MONDAY_AFTER)).toBeNull();
  });

  it('paying: Checkout on her own row, and activation carries her over without deleting her', async () => {
    const l = await winterLifter();
    const n = (await nextBlockFor(db, l, MONDAY_AFTER))!;
    await markNextBlockCheckout(db, l, n.offer);
    const a = await activateCheckout(db, { sessionId: `cs_nb_${l.id}`, pendingId: l.id, plan: 'block', paymentIntent: null }, undefined, MONDAY_AFTER);
    expect(a).toMatchObject({ lifterId: l.id, alreadyIn: false, first: true });
    const [row] = await db.select().from(lifters).where(eq(lifters.id, l.id));
    expect(row).toMatchObject({ meetId: spring.id, blockStart: '2027-03-01', joinEmail: null, joinMeetId: null, deletedAt: null });
    expect(row.paidMeetIds).toEqual([winter.id, spring.id]);
    expect(row.carry!.lifts.squat!.weight).toBe(135);
    expect(row.carry!.caps.squat!.cap).toBe(185);
  });
});
