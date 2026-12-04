// The next block (plan 5.32): the card on /today from the Monday after her meet (or after a demo
// meet), and joining it: a season pass covers it ("Included in your year"), a free entry credit pays
// for it ("Free"), or Stripe Checkout ("Join <meet> · $59"). A demo lifter joins the usual way.
import { eq, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { events, lifters } from '@/db/schema';
import { carryFor, dropOpenSessions } from '@/lib/carry';
import { PLANS, addDays, hasPaidFor, mondayOnOrAfter, offerFor, placeInFlight, realMeets, type Offer } from '@/lib/join';
import { blockDateWords, easternDay } from '@/lib/next-block';
import { meetOf, meetWeekend, type LifterRow } from '@/lib/training';

export type NextBlockHow = 'season' | 'credit' | 'pay' | 'demo';
export type NextBlock = { offer: Offer; how: NextBlockHow; title: string; body: string; primary: string };

export const NEXT_BLOCK_WORDS = {
  title: (start: string) => `Your next block starts ${blockDateWords(start)}.`,
  body: 'Your openers start where this meet ended.',
  primary: (how: NextBlockHow, meetName: string) =>
    how === 'season' ? 'Included in your year' : how === 'credit' ? 'Free' : `Join ${meetName} · $${PLANS.block.cents / 100}`,
};

/** How she'd pay for the offered meet. */
export function howFor(l: Pick<LifterRow, 'isDemo' | 'paidMeetIds' | 'seasonPassUntil' | 'freeEntryCredit'>, o: Offer): NextBlockHow {
  if (l.isDemo) return 'demo';
  if (hasPaidFor(l, o.meet.id, o.meet.opensAt.toISOString().slice(0, 10))) return 'season';
  return l.freeEntryCredit ? 'credit' : 'pay';
}

/**
 * The card, or null. A real lifter sees it from the Monday after her meet's weekend; a demo lifter
 * once her demo meet is done (`demoDone`). Never for the meet she's already in.
 */
export async function nextBlockFor(db: Db, l: LifterRow, now = new Date(), demoDone = false): Promise<NextBlock | null> {
  if (!l.blockStart) return null;
  const today = easternDay(now);
  if (l.isDemo) {
    if (!demoDone) return null;
  } else {
    const weekend = meetWeekend(l, await meetOf(db, l));
    if (!weekend || today < mondayOnOrAfter(addDays(weekend.closes, 1))) return null;
  }
  const offer = offerFor(await realMeets(db), today);
  if (!offer || offer.meet.id === l.meetId) return null;
  const how = howFor(l, offer);
  return { offer, how, title: NEXT_BLOCK_WORDS.title(offer.start), body: NEXT_BLOCK_WORDS.body, primary: NEXT_BLOCK_WORDS.primary(how, offer.meet.name) };
}

/**
 * Season pass or credit: she's in the next block now, in a flight, with her weights carried over.
 * The credit is used up and the meet counts as paid for.
 */
export async function startNextBlock(db: Db, l: LifterRow, offer: Offer, how: 'season' | 'credit', now = new Date()) {
  return db.transaction(async t => {
    const tx = t as unknown as Db;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`next-block:${l.id}`}))`);
    const [cur] = await tx.select().from(lifters).where(eq(lifters.id, l.id));
    if (!cur || cur.meetId === offer.meet.id) return cur ?? null; // a second tap
    if (how === 'credit' && !cur.freeEntryCredit) return null;
    const carry = await carryFor(tx, cur, now);
    await dropOpenSessions(tx, cur.id);
    const flightId = await placeInFlight(tx, offer.meet.id, cur.division, offer.start);
    const [row] = await tx.update(lifters).set({
      meetId: offer.meet.id, flightId, blockStart: offer.start, carry, homeMeetWeights: null,
      ...(how === 'credit' ? { freeEntryCredit: false, paidMeetIds: sql`array_append(${lifters.paidMeetIds}, ${offer.meet.id}::uuid)` } : {}),
    }).where(eq(lifters.id, cur.id)).returning();
    await tx.insert(events).values({ kind: 'next_block', detail: { lifter_id: cur.id, meet_id: offer.meet.id, how }, at: now });
    return row;
  });
}

/** Paying: her own row carries the meet for activateCheckout, which finds her by email and carries her over. */
export async function markNextBlockCheckout(db: Db, l: LifterRow, offer: Offer) {
  await db.update(lifters).set({ joinEmail: l.email, joinMeetId: offer.meet.id }).where(eq(lifters.id, l.id));
}
