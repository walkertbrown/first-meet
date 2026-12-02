// Meet night, live (plan 5.6, 5.29): which part of the night it is, the words for the time, and the
// ticker's last 8 lights. Arithmetic first (no server code), then the one query.
import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, lifters, meets } from '@/db/schema';
import type { LampCall } from '@/lib/board';
import type { TickerItem } from '@/components/ticker';
import { keep, midnight } from '@/lib/own-time';

export { keep };

type LiveTimes = Pick<typeof meets.$inferSelect, 'liveAt' | 'streamStartedAt' | 'liveMinutes'>;
export type LivePhase = 'before' | 'live' | 'after';

/** When Soo's live ends: from when she went live (else the planned start), plus the live length. */
export function liveEnds(m: LiveTimes): Date | null {
  const from = m.streamStartedAt ?? m.liveAt;
  return from ? new Date(from.getTime() + m.liveMinutes * 60_000) : null;
}

/** Before `live_at`, from it, and after the live (5.6). With no `live_at` set it's always before. */
export function livePhase(m: LiveTimes, now = new Date()): LivePhase {
  if (!m.liveAt || (now < m.liveAt && !m.streamStartedAt)) return 'before';
  return now < liveEnds(m)! ? 'live' : 'after';
}


const EASTERN = 'America/New_York', PACIFIC = 'America/Los_Angeles';
const DAY = 86_400_000;

const clock = (d: Date, zone: string) => {
  const s = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).toLowerCase().replace(/[\u202f\u00a0]/g, ' ');
  return s.replace(':00 ', ' ');
};

/**
 * Her own time in brackets, kept on one line (look 8): "(7 pm your time)"; when her day isn't the Eastern day it
 * names hers, "(1 am Sunday your time)"; 12 am always reads "midnight" (5.6, ruled Dec 2, 9:35 and 9:40 AM).
 */
export function yourTime(at: Date, zone: string): string {
  const day = (z: string) => at.toLocaleDateString('en-US', { weekday: 'long', timeZone: z });
  const mine = midnight(clock(at, zone));
  return keep(`(${mine}${day(zone) === day(EASTERN) ? '' : ` ${day(zone)}`} your time)`);
}

/** The widest brackets she can get, kept as hidden room so the swap never moves the page. */
export const YOUR_TIME_ROOM = [keep('(midnight Wednesday your time)'), keep('(12:45 am Wednesday your time)')];


/**
 * "8 pm Eastern · 5 pm Pacific", or, when her device's zone (`zone`, from `Intl`) reads neither Eastern's nor
 * Pacific's hour at that moment, "8 pm Eastern (7 pm your time)" (5.6, as /platform's 5.24; VibeSearch, Dec 2, 1:34 AM;
 * approved 1:40 AM). `zone` null (the server, before the page knows hers) is the Eastern · Pacific form.
 */
export function eastern(at: Date, zone: string | null, pacific: (e: string, p: string) => string = (e, p) => `${e} Eastern · ${p} Pacific`): string {
  const e = clock(at, EASTERN), p = clock(at, PACIFIC);
  if (!zone) return pacific(e, p);
  let mine: string;
  try { mine = clock(at, zone); } catch { return pacific(e, p); }
  if (mine === e || mine === p) return pacific(e, p);
  return `${e} Eastern ${yourTime(at, zone)}`;
}

/** The day in Eastern: "Saturday", or, more than 6 days out, "Saturday, February 27," with the date (5.6). */
function easternDay(at: Date, now: Date): string {
  const opts: Intl.DateTimeFormatOptions = at.getTime() - now.getTime() > 6 * DAY
    ? { weekday: 'long', month: 'long', day: 'numeric', timeZone: EASTERN } : { weekday: 'long', timeZone: EASTERN };
  const d = at.toLocaleDateString('en-US', opts);
  return opts.month ? `${d.replace(/ (\d+)$/, '\u00a0$1')},` : d;
}

/** "Saturday at 8 pm Eastern · 5 pm Pacific."; more than 6 days out "Saturday, February 27, at 8 pm Eastern · 5 pm Pacific." */
export function liveWhen(liveAt: Date, now = new Date(), zone: string | null = null): string {
  return `${easternDay(liveAt, now)} at ${eastern(liveAt, zone)}.`;
}

/** The stream box with no video ID yet: "Soo's live starts at 8 pm Eastern (5 pm Pacific)." */
export const noStreamYet = (liveAt: Date | null, zone: string | null = null) => liveAt
  ? `Soo’s live starts at ${eastern(liveAt, zone, (e, p) => `${e} Eastern ${keep(`(${p} Pacific)`)}`)}.`
  : `Soo’s live starts at 8 pm Eastern ${keep('(5 pm Pacific)')}.`;

/**
 * The empty board before the platform opens: "No totals yet. The platform opens Friday at 6 am Eastern.", dated more than
 * 6 days before `opens_at`, and "(5 am your time)" outside Eastern and Pacific (5.6). Once it's open, "No totals yet."
 */
export function boardEmpty(opensAt: Date | null, now = new Date(), zone: string | null = null): string {
  if (!opensAt) return 'No totals yet. The platform opens Friday at 6 am Eastern.';
  if (opensAt <= now) return 'No totals yet.';
  return `No totals yet. The platform opens ${easternDay(opensAt, now)} at ${eastern(opensAt, zone, e => `${e} Eastern`)}.`;
}

/** The countdown: "h:mm:ss", never below 0:00:00. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
}

/** The page title's time: "88 days" more than 24 hours out (whole days, rounded up; never "1 day"), else the countdown. */
export function liveIn(ms: number): { text: string; ticking: boolean } {
  return ms > DAY ? { text: keep(`${Math.ceil(ms / DAY)} days`), ticking: false } : { text: countdown(ms), ticking: true };
}

/** "WINTER 2027" from the meet's name. */
export const meetEyebrow = (name: string) => `MEET NIGHT · ${name.toUpperCase()}`;

/** A landed attempt's three mini lamps: the referee's lights, or three pulsing for a close call. */
export function tickerLamps(a: { call: 'white' | 'red' | 'close' | null; status: string; lights: ('white' | 'red')[] | null }): LampCall[] {
  if (a.call === 'close' || a.status === 'close_call') return ['pulse', 'pulse', 'pulse'];
  const l = a.lights?.length === 3 ? a.lights : a.call ? [a.call, a.call, a.call] : [];
  return l.length ? l : ['off', 'off', 'off'];
}

/** The ticker (5.6): the meet's last 8 lights, newest first. */
export async function latestLights(db: Db, meetId: string, n = 8): Promise<TickerItem[]> {
  const landed = sql`coalesce(${attempts.judgedAt}, ${attempts.uploadedAt})`;
  const rows = await db.select({
    id: attempts.id, lift: attempts.lift, number: attempts.number, weight: attempts.weight, reps: attempts.repsDeclared,
    call: attempts.call, status: attempts.status, lights: attempts.lights,
    name: lifters.cardName, division: lifters.division, units: lifters.units,
  }).from(attempts).innerJoin(lifters, eq(lifters.id, attempts.lifterId))
    .where(and(eq(attempts.meetId, meetId), isNull(lifters.deletedAt), or(isNotNull(attempts.call), eq(attempts.status, 'close_call'))))
    .orderBy(desc(landed)).limit(n);
  return rows.map(r => ({
    id: r.id, name: r.name, division: r.division, lift: r.lift, number: r.number, weight: r.weight,
    reps: r.division === 'home' ? r.reps : null, units: r.units, lamps: tickerLamps(r),
  }));
}
