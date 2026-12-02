// The next block's start (plan 3.2, 5.24, item 76): read from the next real meet whose block hasn't
// started yet, so Walker's answer on #spring-date is a change to a row, not to the code.
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { CLIP_GRACE_MS } from '@/lib/meet-window';
import type { Db } from '@/db';
import { meets } from '@/db/schema';
import realMeets from '@/db/real-meets.json';

/** The real meets item 76 gives dates to: Winter's block, and the Spring 2027 meet (the team's pick on #spring-date).
 *  The rows live in web/db/real-meets.json, which the deploy's migrate step also seeds (plan 3.2), so they
 *  exist before anyone signs in; ensureRealMeets stays as a backstop. */
export const REAL_MEETS = realMeets.map(m => ({
  slug: m.slug, name: m.name, blockStartsOn: m.blockStartsOn,
  opensAt: new Date(m.opensAt), closesAt: new Date(m.closesAt), liveAt: new Date(m.liveAt),
}));

/** Adds the real meets if they're missing, and Winter's block date if its row has none. Never changes a date already set. */
export async function ensureRealMeets(db: Db) {
  for (const m of REAL_MEETS) {
    const flightHourCutoffAt = new Date(m.opensAt.getTime() - 72 * 3_600_000);
    // item 86: the clip deadline is the close + 6 h (3.8)
    const clipDeadlineAt = new Date(m.closesAt.getTime() + CLIP_GRACE_MS);
    await db.insert(meets).values({ ...m, kind: 'real', status: 'upcoming', flightHourCutoffAt, clipDeadlineAt }).onConflictDoNothing();
    // plan 3.2 (Dec 2): any date a real row lacks is filled, opens/closes/live included; a set one never moves
    await db.update(meets).set({ opensAt: m.opensAt }).where(and(eq(meets.slug, m.slug), isNull(meets.opensAt)));
    await db.update(meets).set({ closesAt: m.closesAt }).where(and(eq(meets.slug, m.slug), isNull(meets.closesAt)));
    await db.update(meets).set({ liveAt: m.liveAt }).where(and(eq(meets.slug, m.slug), isNull(meets.liveAt)));
    await db.update(meets).set({ clipDeadlineAt }).where(and(eq(meets.slug, m.slug), isNull(meets.clipDeadlineAt)));
    await db.update(meets).set({ blockStartsOn: m.blockStartsOn }).where(and(eq(meets.slug, m.slug), isNull(meets.blockStartsOn)));
    await db.update(meets).set({ flightHourCutoffAt }).where(and(eq(meets.slug, m.slug), isNull(meets.flightHourCutoffAt)));
  }
}

/** Today in Eastern, as YYYY-MM-DD. */
export const easternDay = (now: Date) => now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** "Monday, March 1": a date-only value, written without moving it across a time zone. */
export const blockDateWords = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** The next block's start in words, or "soon" when no real meet's block is still ahead. */
export async function nextBlockStarts(db: Db, now = new Date()): Promise<string> {
  const [m] = await db.select({ day: meets.blockStartsOn }).from(meets)
    .where(and(eq(meets.kind, 'real'), gt(meets.blockStartsOn, easternDay(now))))
    .orderBy(asc(meets.blockStartsOn)).limit(1);
  return m?.day ? blockDateWords(m.day) : 'soon';
}
