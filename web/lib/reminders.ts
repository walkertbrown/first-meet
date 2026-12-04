// Piece 20's reminders (phase 8; times and order settled by The Playner, Dec 4), all Eastern:
//   - "Your session is today": 7 am on her session days, weeks 1–11, while "Session reminders" is on; never a demo.
//   - Meet week: Monday of week 12, 9 am.
//   - The platform is open: Friday 6 am (the meet's opening).
//   - Soo is live in an hour: Saturday 7 pm (an hour before meet night).
//   - Results: when "Make the board final" is pressed (5.35), to each woman who totaled; and "You finished your
//     first meet" to each woman who bombed out (item 128), in results' slot. Never to a demo lifter.
// Each is queued once (a key per lifter and day or meet) and sent after the replay's, in the order
// results, live in an hour, platform open, meet week, session today, and only while 20 of the day's
// limit are unused, so sign-in links always have room. A session reminder still waiting when its day
// ends, or a live-in-an-hour one at 8 pm, is dropped, not sent late, and /ops counts it.
// Only the session reminder carries List-Unsubscribe (RFC 8058): a POST to its signed link turns
// reminders off; a GET only shows a page with the button. Meet weekend emails always come.
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { emails, lifters, meets, type EmailKind } from '@/db/schema';
import { boardRows, ordinal, placeOf } from '@/lib/board';
import { ensureCardToken } from '@/lib/card/card-data';
import { appUrl, meetLifters, readoutEmail } from '@/lib/host-data';
import { easternDay } from '@/lib/next-block';
import { blockWeek, dayOn } from '@/lib/program';
import { etWallToUtc } from '@/lib/meet-week-words';
import { signinBody, SIGNIN_SUBJECT } from '@/lib/auth';
import { meetTotal } from '@/lib/meet';
import { loadTraining, todayPlace } from '@/lib/training';
import { moveName } from '@/lib/training-words';

export { KEEP_FREE, REMINDER_KINDS } from '@/lib/email';

const DAY_MS = 86_400_000;
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const etHour = (d: Date) => Number(d.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }));
const shortDate = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });

/** "Feb 26–27", or "Feb 28 – Mar 1" across a month: plain text for an email. */
export function weekendText(opens: Date, closes: Date): string {
  const a = shortDate(opens), b = shortDate(closes);
  if (a === b) return a;
  const [am, ad] = a.split(' '), [bm, bd] = b.split(' ');
  return am === bm ? `${am} ${ad}–${bd}` : `${a} – ${b}`;
}

const listWords = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''));

/** Piece 20's words. */
export const REMINDER_WORDS = {
  sessionToday: (day: string, lifts: string[], minutes: number, link: string) => ({
    subject: `Session ${day} today: ${listWords(lifts)}`,
    body: `About ${minutes} minutes. Open First Meet: ${link}. Turn these off in Settings.`,
  }),
  meetWeek: (dates: string, link: string) => ({
    subject: 'Meet week: choose your openers by Thursday',
    body: `Your meet weekend is ${dates}. Choose your openers and pick your flight time: ${link}.`,
  }),
  platformOpen: (cardName: string) => ({
    subject: 'The platform is open',
    body: `Lift your nine attempts any time until Saturday 6 pm Eastern. Good luck, ${cardName}.`,
  }),
  liveHour: (link: string) => ({
    subject: 'Soo is live in an hour',
    body: `Meet night starts at 8 pm Eastern. Every woman who totaled is on her screen: ${link}.`,
  }),
  /** Item 128: 5.28's words, without naming the lift she missed. */
  bombed: (link: string) => ({
    subject: 'You finished your first meet',
    body: `Bombed out happens to champions. There’s no total this time, but every lift still counts in your training log. Your next meet is free. We’ve added it to your account. Your meet: ${link}.`,
  }),
  results: (meetName: string, place: number, division: 'barbell' | 'home', ageGroup: string, link: string) => ({
    subject: `Your ${meetName} results`,
    body: `${ordinal(place)} in ${division === 'home' ? 'Home' : 'Barbell'} · ${ageGroup}. Your card: ${link}.`,
  }),
};

// ---------- queueing ----------

async function queueOnce(db: Db, e: { lifterId: string; kind: EmailKind; key: string; subject: string; body: string; sendAfter: Date; dropAfter?: Date | null }) {
  const r = await db.insert(emails).values({ ...e, dropAfter: e.dropAfter ?? null }).onConflictDoNothing({ target: emails.key }).returning({ id: emails.id });
  return r.length;
}

type Person = typeof lifters.$inferSelect;

/** The session reminder she'd get today, or null: 7 am on a session day, weeks 1–11, with a session left to do. */
export async function sessionReminder(db: Db, l: Person, now: Date, env = process.env) {
  if (l.isDemo || !l.reminders || !l.email || !l.blockStart || l.deletedAt) return null;
  const today = easternDay(now);
  const week = blockWeek(l.blockStart, today);
  if (week < 1 || week > 11 || etHour(now) < 7) return null;
  if (dayOn(new Date(`${today}T00:00:00Z`).getUTCDay(), l.sessionDays?.length ? l.sessionDays : undefined) === null) return null;
  const t = await loadTraining(db, l.id);
  if (!t) return null;
  const place = todayPlace(t, now);
  if (place.kind !== 'session') return null;
  const mains = place.plan.moves.filter(m => m.lift || m.movement.includes('squat') || m.movement.includes('press') || m.movement.includes('deadlift'));
  const words = REMINDER_WORDS.sessionToday(place.day, mains.slice(0, 2).map(m => moveName(l.division, m.movement)), place.plan.minutes, `${appUrl(env)}/today`);
  return { ...words, key: `session_today:${l.id}:${today}`, dropAfter: etWallToUtc(plusDays(today, 1), 0) };
}

/**
 * One pass (each minute, from the mailer): queues every reminder now due that isn't queued yet.
 * Results are queued by "Make the board final" instead (queueResults).
 */
export async function queueReminders(db: Db, now = new Date(), env = process.env): Promise<number> {
  let n = 0;
  const people = await db.select().from(lifters)
    .where(and(eq(lifters.isDemo, false), isNotNull(lifters.email), isNull(lifters.deletedAt), isNotNull(lifters.meetId), isNotNull(lifters.blockStart)));
  if (!people.length) return 0;
  const meetIds = [...new Set(people.map(p => p.meetId!))];
  const ms = new Map((await db.select().from(meets).where(inArray(meets.id, meetIds))).map(m => [m.id, m]));
  const today = easternDay(now);
  const had = new Set((await db.select({ key: emails.key }).from(emails)
    .where(and(isNotNull(emails.key), gte(emails.createdAt, new Date(now.getTime() - 120 * DAY_MS))))).map(r => r.key));
  for (const l of people) {
    const m = ms.get(l.meetId!);
    // session today
    if (!had.has(`session_today:${l.id}:${today}`)) {
      const s = await sessionReminder(db, l, now, env);
      if (s) n += await queueOnce(db, { lifterId: l.id, kind: 'session_today', key: s.key, subject: s.subject, body: s.body, sendAfter: now, dropAfter: s.dropAfter });
    }
    if (!m?.opensAt || !m.closesAt) continue;
    // meet week: Monday of week 12, 9 am, until the platform opens
    const monday = plusDays(l.blockStart!, 77);
    const mwKey = `meet_week:${l.id}:${m.id}`;
    if (!had.has(mwKey) && today >= monday && now >= etWallToUtc(monday, 9) && now < m.opensAt) {
      const w = REMINDER_WORDS.meetWeek(weekendText(m.opensAt, m.closesAt), `${appUrl(env)}/meet-week`);
      n += await queueOnce(db, { lifterId: l.id, kind: 'meet_week', key: mwKey, ...w, sendAfter: now });
    }
    // the platform is open: from Friday 6 am, while it's open
    const poKey = `platform_open:${l.id}:${m.id}`;
    if (!had.has(poKey) && now >= m.opensAt && now < m.closesAt && m.status !== 'final') {
      n += await queueOnce(db, { lifterId: l.id, kind: 'platform_open', key: poKey, ...REMINDER_WORDS.platformOpen(l.cardName), sendAfter: now });
    }
    // live in an hour: from 7 pm; dropped at 8 pm
    const lhKey = `live_hour:${l.id}:${m.id}`;
    if (m.liveAt && !had.has(lhKey) && now >= new Date(m.liveAt.getTime() - 3_600_000) && now < m.liveAt) {
      n += await queueOnce(db, { lifterId: l.id, kind: 'live_hour', key: lhKey, ...REMINDER_WORDS.liveHour(`${appUrl(env)}/live`), sendAfter: now, dropAfter: m.liveAt });
    }
  }
  return n;
}

/** "Make the board final": each real lifter who totaled gets her place and her card, and each who bombed out gets
 *  "You finished your first meet" with a link to her 5.28 page (item 128). Never twice. Counts both. */
export async function queueResults(db: Db, meet: { id: string; name: string }, now = new Date(), env = process.env): Promise<number> {
  const list = await meetLifters(db, meet.id);
  if (!list.length) return 0;
  const real = new Map((await db.select().from(lifters).where(and(inArray(lifters.id, list.map(l => l.id)), eq(lifters.isDemo, false), isNotNull(lifters.email), isNull(lifters.deletedAt)))).map(l => [l.id, l]));
  let n = 0;
  for (const division of ['barbell', 'home'] as const) {
    const rows = boardRows(list, division, true);
    for (const r of rows) {
      const l = real.get(r.id);
      if (!l) continue;
      const p = placeOf(rows, r.id)!;
      const token = await ensureCardToken(db, l);
      const w = REMINDER_WORDS.results(meet.name, p.place, division, p.ageGroup, `${appUrl(env)}/card/${token}`);
      n += await queueOnce(db, { lifterId: l.id, kind: 'results', key: `results:${l.id}:${meet.id}`, ...w, sendAfter: now });
    }
  }
  for (const l of list) {
    if (!real.has(l.id) || meetTotal(l.attempts, l.division, true).kind !== 'bombed') continue;
    const w = REMINDER_WORDS.bombed(`${appUrl(env)}/platform/total`);
    n += await queueOnce(db, { lifterId: l.id, kind: 'results', key: `bombed:${l.id}:${meet.id}`, ...w, sendAfter: now });
  }
  return n;
}

/** /ops "Reminders not sent today · <n>": dropped in this UTC day (as Resend counts the day). */
export async function remindersDroppedToday(db: Db, now = new Date()): Promise<number> {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [r] = await db.execute<{ n: number }>(sql`select count(*)::int as n from emails where status = 'dropped'
    and drop_after >= ${day.toISOString()} and drop_after < ${new Date(day.getTime() + DAY_MS).toISOString()}`);
  return r.n;
}

// ---------- /ops: each email, from a made-up lifter ----------

/** The eight emails of piece 20 (The Playner, Dec 4: sign-in too; item 128's bomb-out), filled from a made-up lifter, for "Show each email" and "Send each email to me". */
export function sampleEmails(env = process.env): { name: string; subject: string; body: string }[] {
  const site = appUrl(env);
  const at = new Date('2027-02-28T01:12:00Z');
  return [
    { name: 'Sign-in', subject: SIGNIN_SUBJECT, body: signinBody(`${site}/signin/link?t=sample`) },
    { name: 'Your session is today', ...REMINDER_WORDS.sessionToday('A', ['Squat', 'Bench press'], 40, `${site}/today`) },
    { name: 'Meet week', ...REMINDER_WORDS.meetWeek(weekendText(new Date('2027-02-26T11:00:00Z'), new Date('2027-02-27T23:00:00Z')), `${site}/meet-week`) },
    { name: 'Platform open', ...REMINDER_WORDS.platformOpen('Dana Ruiz') },
    { name: 'Live in an hour', ...REMINDER_WORDS.liveHour(`${site}/live`) },
    { name: 'Soo moments', ...readoutEmail('read', at, `${site}/moment/sample`) },
    { name: 'Bombed out', ...REMINDER_WORDS.bombed(`${site}/platform/total`) },
    { name: 'Results', ...REMINDER_WORDS.results('Winter 2027', 3, 'barbell', '40–49', `${site}/card/sample`) },
  ];
}

/** /ops: the last "Send each email to me" run, with Resend's accepted ids. */
export async function lastTestEmails(db: Db) {
  return db.select({ subject: emails.subject, status: emails.status, providerId: emails.providerId, createdAt: emails.createdAt, error: emails.error })
    .from(emails).where(eq(emails.kind, 'test')).orderBy(desc(emails.createdAt)).limit(8);
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Each minute, once per process (instrumentation-node.ts), beside the mailer. Two instances can't queue one twice: the key is unique. */
export function startReminders(db: Db, everyMs = 60_000, env = process.env) {
  if (timer) return;
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const n = await queueReminders(db, new Date(), env);
      if (n) console.log(JSON.stringify({ msg: 'reminders queued', n }));
    } catch (e) {
      console.log(JSON.stringify({ msg: 'reminders error', error: (e as Error).message }));
    } finally {
      busy = false;
    }
  }, everyMs);
  timer.unref?.();
}
