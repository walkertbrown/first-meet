// Joining (plan 5.8–5.14, piece 15). Five steps, held in a signed cookie and an unpaid lifter row:
//   1 /join        the meet and division        -> the cookie
//   2 /join/about  the card, birth year, email   -> an unpaid row (email in join_email, `email` null)
//   3 /join/ready  the health questions          -> readiness_answers, readiness_ok_at
//   4 /join/rules  the waiver                    -> waiver_ok_at
//   5 /join/pay    Stripe Checkout               -> activateCheckout(), from the webhook or /welcome
// An unpaid row is never an account (5.13, approved Dec 1): `email` is set only at activation.
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { checkouts, events, flights, lifters, meets, type Division, type HomeWeight } from '@/db/schema';
import { carryFor, dropOpenSessions } from '@/lib/carry';
import { newCornerToken } from '@/lib/demo';
import { easternDay } from '@/lib/next-block';
import { readSigned, signValue } from '@/lib/session';

export const JOIN_COOKIE = 'fm_join';
/** The join cookie: the meet and division from step 1, then the unpaid row from step 2. */
export type JoinState = { m: string; d: Division; p?: string; exp: number };
const JOIN_DAYS = 2;

export function encodeJoin(s: Omit<JoinState, 'exp'>, now = Date.now(), key?: string) {
  return { value: signValue({ ...s, exp: now + JOIN_DAYS * 86_400_000 }, key), maxAge: JOIN_DAYS * 86_400 };
}

export function decodeJoin(value: string | undefined | null, now = Date.now(), key?: string): JoinState | null {
  const s = readSigned<JoinState>(value, key);
  if (!s || typeof s.m !== 'string' || (s.d !== 'barbell' && s.d !== 'home') || !(s.exp > now)) return null;
  if (s.p !== undefined && typeof s.p !== 'string') return null;
  return s;
}

export function joinCookieHeader(value: string, maxAge: number) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${JOIN_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const clearJoinCookie = () => joinCookieHeader('', 0);

export function joinFrom(req: Request): JoinState | null {
  const raw = req.headers.get('cookie') ?? '';
  const m = new RegExp(`(?:^|;\\s*)${JOIN_COOKIE}=([^;]+)`).exec(raw);
  return decodeJoin(m?.[1]);
}

// ---------- dates (5.8) ----------

const DAY_MS = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(dayMs(day) + n * DAY_MS).toISOString().slice(0, 10);
/** 0 = Sunday … 6 = Saturday, for a date-only value. */
export const weekday = (day: string) => new Date(dayMs(day)).getUTCDay();
/** Today if it's a Monday, else the Monday after: the block she'd start (5.8, "the block that starts on the next Monday"). */
export const mondayOnOrAfter = (day: string) => addDays(day, (8 - weekday(day)) % 7);
/** Week 12, meet week, starts 11 weeks after the block's first Monday. */
export const meetWeekMonday = (blockStartsOn: string) => addDays(blockStartsOn, 77);
/** Weeks of training from her first Monday to meet week, both counted. */
export const weeksLeft = (start: string, blockStartsOn: string) =>
  Math.round((dayMs(meetWeekMonday(blockStartsOn)) - dayMs(start)) / (7 * DAY_MS)) + 1;
/** 5.8: under 6 weeks left, this meet isn't offered. */
export const MIN_WEEKS = 6;

export type RealMeet = { id: string; slug: string; name: string; blockStartsOn: string; opensAt: Date; closesAt: Date };
export type Offer = {
  meet: RealMeet;
  /** Her block's first Monday: the meet's own block, or the next Monday when she's late. */
  start: string;
  weeks: number;
  /** She's joining after the block began, with 6 or more weeks left. */
  late: boolean;
  /** The next meet had under 6 weeks left, so this is the meet after. */
  skipped: boolean;
};

/** The meet she can join today (5.8), from the real meets in block order. */
export function offerFor(real: RealMeet[], today: string): Offer | null {
  const next = mondayOnOrAfter(today);
  let skipped = false;
  for (const meet of [...real].sort((a, b) => a.blockStartsOn.localeCompare(b.blockStartsOn))) {
    const start = next > meet.blockStartsOn ? next : meet.blockStartsOn;
    if (start > meetWeekMonday(meet.blockStartsOn)) continue; // long past
    const weeks = weeksLeft(start, meet.blockStartsOn);
    if (weeks < MIN_WEEKS) { skipped = true; continue; }
    return { meet, start, weeks, late: start > meet.blockStartsOn, skipped };
  }
  return null;
}

const NB = ' ';
const WJ = '⁠';
const easternParts = (d: Date) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).formatToParts(d);
  return { month: p.find(x => x.type === 'month')!.value, day: p.find(x => x.type === 'day')!.value };
};
/** "Feb 26–27" (or "Apr 30–May 1"), in Eastern, with the dash held to both sides (look 2). */
export function meetWeekendWords(opensAt: Date, closesAt: Date) {
  const a = easternParts(opensAt), b = easternParts(closesAt);
  const end = a.month === b.month ? b.day : `${b.month}${NB}${b.day}`;
  return `${a.month}${NB}${a.day}${WJ}–${WJ}${end}`;
}
/** "Mon Dec 7", for a date-only value. */
export const shortDayWords = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  const w = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(' ', NB);
  return `${w} ${md}`;
};
/** "Monday, December 7", for Welcome's first session. */
export const longDayWords = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** The meet card's words (5.8). */
export function offerWords(o: Offer) {
  const weekend = meetWeekendWords(o.meet.opensAt, o.meet.closesAt);
  if (o.late) return { label: o.meet.name, line: `Join now: ${o.weeks} weeks of training, then the meet.`, small: null };
  return {
    label: o.meet.name,
    line: `Train from ${shortDayWords(o.start)} · meet weekend ${weekend}`,
    small: o.skipped ? 'Until then, you can try lifts and watch meet night free.' : null,
  };
}

export async function realMeets(db: Db): Promise<RealMeet[]> {
  const rows = await db.select().from(meets).where(eq(meets.kind, 'real')).orderBy(asc(meets.blockStartsOn));
  return rows.filter(m => m.blockStartsOn && m.opensAt && m.closesAt).map(m => ({
    id: m.id, slug: m.slug, name: m.name, blockStartsOn: m.blockStartsOn!, opensAt: m.opensAt!, closesAt: m.closesAt!,
  }));
}

export async function offeredMeet(db: Db, now = new Date()) {
  return offerFor(await realMeets(db), easternDay(now));
}

// ---------- the division helper (5.8) ----------

export { suggestDivision, type DivisionAnswers } from '@/lib/division';

// ---------- about you (5.9, 3.6) ----------

/** 3.6: the meet's year − her birth year. */
export function ageGroupFor(meetYear: number, birthYear: number) {
  const age = meetYear - birthYear;
  if (age >= 70) return '70+';
  if (age >= 60) return '60–69';
  if (age >= 50) return '50–59';
  if (age >= 40) return '40–49';
  return 'Open';
}
/** The year list: newest first, stopping at the year that makes her 18 on the meet. */
export const birthYears = (meetYear: number) => Array.from({ length: 83 }, (_, i) => meetYear - 18 - i);

export const BAR_WEIGHTS = [45, 35, 20, 15] as const;
export const barWords = (w: number) => `${w}${NB}${w >= 35 ? 'lb' : 'kg'}`;
export const HOME_WEIGHTS = { lb: [5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50], kg: [2, 4, 5, 6, 8, 10, 12, 16, 20, 24] } as const;

export const ABOUT_ERRORS = {
  card_name: 'Add the name you’d like on your card.',
  birth_year: 'Pick the year you were born.',
  email: 'That email doesn’t look right. Check it and try again.',
} as const;
export type AboutField = keyof typeof ABOUT_ERRORS;

export type About = {
  cardName: string; sayIt: string; birthYear: number; hometown: string; whyLine: string; email: string;
  units: 'lb' | 'kg'; barWeight: number | null; homeWeights: HomeWeight[];
};

const str = (v: FormDataEntryValue | null | undefined) => (typeof v === 'string' ? v : '').trim().replace(/\s+/g, ' ');
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;
export const normalEmail = (e: string) => e.trim().toLowerCase();

/** Reads step 2's form. Every error comes back at once, with what she typed. */
export function parseAbout(form: FormData, division: Division, meetYear: number):
  { ok: true; about: About } | { ok: false; errors: Partial<Record<AboutField, string>> } {
  const errors: Partial<Record<AboutField, string>> = {};
  const cardName = str(form.get('card_name')).slice(0, 40);
  if (cardName.length < 2) errors.card_name = ABOUT_ERRORS.card_name;
  const by = Number(str(form.get('birth_year')));
  if (!Number.isInteger(by) || !birthYears(meetYear).includes(by)) errors.birth_year = ABOUT_ERRORS.birth_year;
  const email = normalEmail(str(form.get('email')));
  if (!EMAIL_RE.test(email) || email.length > 254) errors.email = ABOUT_ERRORS.email;
  if (Object.keys(errors).length) return { ok: false, errors };
  const units = form.get('units') === 'kg' ? 'kg' : 'lb';
  const bar = Number(form.get('bar_weight'));
  const list: readonly number[] = HOME_WEIGHTS[units];
  const homeWeights: HomeWeight[] = division === 'home'
    ? form.getAll('home_weight').flatMap(v => {
        const [w, kind] = String(v).split(':');
        const n = Number(w);
        return list.includes(n) && (kind === 'pair' || kind === 'bell') ? [{ weight: n, kind } as HomeWeight] : [];
      })
    : [];
  return {
    ok: true,
    about: {
      cardName, sayIt: str(form.get('say_it')).slice(0, 40), birthYear: by, hometown: str(form.get('hometown')).slice(0, 40),
      whyLine: str(form.get('why_line')).slice(0, 90), email, units,
      barWeight: division === 'barbell' ? ((BAR_WEIGHTS as readonly number[]).includes(bar) ? bar : 45) : null,
      homeWeights,
    },
  };
}

/** Writes step 2 to her unpaid row: the row the cookie names if it's still unpaid, else a new one. */
export async function saveAbout(db: Db, s: JoinState, a: About, meetYear: number): Promise<string> {
  const values = {
    cardName: a.cardName, sayIt: a.sayIt, birthYear: a.birthYear, ageGroup: ageGroupFor(meetYear, a.birthYear),
    hometown: a.hometown, whyLine: a.whyLine, units: a.units, division: s.d, barWeight: a.barWeight, homeWeights: a.homeWeights,
    joinEmail: a.email, joinMeetId: s.m,
  };
  if (s.p) {
    const [u] = await db.update(lifters).set(values)
      .where(and(eq(lifters.id, s.p), isNull(lifters.email), isNull(lifters.joinedAt), isNull(lifters.deletedAt), eq(lifters.isDemo, false)))
      .returning({ id: lifters.id });
    if (u) return u.id;
  }
  const [r] = await db.insert(lifters).values(values).returning({ id: lifters.id });
  return r.id;
}

/** Her unpaid row, if the cookie names one that's still unpaid. */
export async function pendingRow(db: Db, s: JoinState | null) {
  if (!s?.p) return null;
  const [l] = await db.select().from(lifters)
    .where(and(eq(lifters.id, s.p), isNull(lifters.email), isNull(lifters.joinedAt), isNull(lifters.deletedAt), eq(lifters.isDemo, false)));
  return l ?? null;
}

// ---------- ready (5.10) and the rules (5.11) ----------

export const READY_QUESTIONS = [
  'Has a doctor ever said you have a heart condition or high blood pressure?',
  'Do you get chest pain at rest, in daily life, or when you’re active?',
  'In the last year, have you lost your balance from dizziness, or passed out?',
  'Do you have another long-term health condition?',
  'Do you take medicine for a long-term condition?',
  'Do you have a bone, joint or muscle problem that activity could make worse?',
  'Has a doctor ever said you should only be active under medical supervision?',
  'Are you pregnant, or have you given birth in the last 6 months?',
] as const;

/** Step 3: every question answered; with any yes, the doctor box ticked. */
export function parseReady(form: FormData): { ok: true; answers: ('yes' | 'no')[]; doctor: boolean } | { ok: false; reason: 'unanswered' | 'doctor' } {
  const answers = READY_QUESTIONS.map((_, i) => form.get(`q${i + 1}`));
  if (answers.some(a => a !== 'yes' && a !== 'no')) return { ok: false, reason: 'unanswered' };
  const yes = answers.includes('yes');
  const doctor = form.get('doctor') === 'on';
  if (yes && !doctor) return { ok: false, reason: 'doctor' };
  return { ok: true, answers: answers as ('yes' | 'no')[], doctor: yes && doctor };
}

export async function saveReady(db: Db, id: string, r: { answers: ('yes' | 'no')[]; doctor: boolean }, now = new Date()) {
  await db.update(lifters).set({ readinessAnswers: { answers: r.answers, checked_with_doctor: r.doctor }, readinessOkAt: now }).where(eq(lifters.id, id));
}

export async function saveWaiver(db: Db, id: string, now = new Date()) {
  await db.update(lifters).set({ waiverOkAt: now }).where(eq(lifters.id, id));
}

/** Which step she should be on, given what she's done: the pages send her back to it. */
export function stepFor(s: JoinState | null, row: { readinessOkAt: Date | null; waiverOkAt: Date | null } | null): '/join' | '/join/about' | '/join/ready' | '/join/rules' | '/join/pay' {
  if (!s) return '/join';
  if (!row) return '/join/about';
  if (!row.readinessOkAt) return '/join/ready';
  if (!row.waiverOkAt) return '/join/rules';
  return '/join/pay';
}

// ---------- pay (5.12) ----------

export type Plan = 'block' | 'season';
export const PLANS: Record<Plan, { label: string; cents: number }> = {
  block: { label: 'One block · $59', cents: 5900 },
  season: { label: 'A year · $149', cents: 14900 },
};
export const planLine = (p: Plan, meetName: string) =>
  p === 'block' ? `12 weeks of training and the ${meetName.replace(/ \d{4}$/, '')} meet.` : 'Four blocks and four meets. Save $87.';

// ---------- flights (3.2, piece 18) ----------

export const FLIGHT_SIZE = 10;

/** Her flight: the newest one for her meet, division and block that has room, else a new one numbered after the meet's last. */
export async function placeInFlight(tx: Db, meetId: string, division: Division, blockStart: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`flight:${meetId}`}))`);
  const open = await tx.execute<{ id: string }>(sql`
    select f.id from ${flights} f
    where f.meet_id = ${meetId} and f.division = ${division} and f.block_start = ${blockStart}
      and (select count(*) from ${lifters} l where l.flight_id = f.id and l.deleted_at is null) < ${FLIGHT_SIZE}
    order by f.number desc limit 1`);
  if (open[0]) return open[0].id;
  const [{ n }] = await tx.execute<{ n: number }>(sql`select coalesce(max(number), 0)::int + 1 as n from ${flights} where meet_id = ${meetId}`);
  const [f] = await tx.insert(flights).values({ meetId, division, blockStart, number: n }).returning({ id: flights.id });
  return f.id;
}

// ---------- activation (5.13, piece 15) ----------

export type Activation = { lifterId: string; alreadyIn: boolean; first: boolean; paymentIntent: string | null; refundedAt: Date | null };

const yearAfter = (now: Date) => { const d = new Date(now); d.setUTCFullYear(d.getUTCFullYear() + 1); return d.toISOString().slice(0, 10); };

/**
 * Activates one paid Checkout Session, once. The webhook and /welcome both call it; whichever comes
 * second gets the first one's result back. A new email becomes the account; an email that already has
 * one gets the payment, and the unpaid row is deleted (5.13, approved Dec 1). `onFirst` runs inside the
 * same transaction, only the first time (the welcome email).
 */
export async function activateCheckout(
  db: Db,
  c: { sessionId: string; pendingId: string; plan: Plan; paymentIntent: string | null },
  onFirst?: (tx: Db, lifterId: string) => Promise<void>,
  now = new Date(),
): Promise<Activation | null> {
  return db.transaction(async t => {
    const tx = t as unknown as Db;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`checkout:${c.sessionId}`}))`);
    const [done] = await tx.select().from(checkouts).where(eq(checkouts.sessionId, c.sessionId));
    if (done) return done.lifterId ? { lifterId: done.lifterId, alreadyIn: done.alreadyIn, first: false, paymentIntent: done.paymentIntent, refundedAt: done.refundedAt } : null;

    const [p] = await tx.select().from(lifters).where(and(eq(lifters.id, c.pendingId), isNull(lifters.deletedAt)));
    if (!p || !p.joinEmail || !p.joinMeetId) return null;
    const [meet] = await tx.select().from(meets).where(eq(meets.id, p.joinMeetId));
    if (!meet?.blockStartsOn) return null;
    const email = normalEmail(p.joinEmail);
    const offer = offerFor([{ id: meet.id, slug: meet.slug, name: meet.name, blockStartsOn: meet.blockStartsOn, opensAt: meet.opensAt ?? now, closesAt: meet.closesAt ?? now }], easternDay(now));
    const blockStart = offer?.start ?? meet.blockStartsOn;
    const meetDay = (meet.opensAt ?? now).toISOString().slice(0, 10);

    const [existing] = await tx.select().from(lifters)
      .where(and(eq(lifters.email, email), isNull(lifters.deletedAt), eq(lifters.isDemo, false)));
    let lifterId: string;
    let alreadyIn = false;
    if (existing) {
      alreadyIn = existing.paidMeetIds.includes(meet.id) || (!!existing.seasonPassUntil && existing.seasonPassUntil >= meetDay);
      if (!alreadyIn) {
        // 5.32: a lifter coming back from a block carries her weights and caps over
        const next = !!existing.meetId && existing.meetId !== meet.id && !!existing.blockStart;
        const carry = next ? await carryFor(tx, existing, now) : existing.carry;
        if (next) await dropOpenSessions(tx, existing.id);
        const flightId = await placeInFlight(tx, meet.id, existing.division, blockStart);
        await tx.update(lifters).set({
          carry, ...(next ? { homeMeetWeights: null } : {}),
          ...(existing.id === p.id ? { joinEmail: null, joinMeetId: null } : {}),
          ...(c.plan === 'season' ? { seasonPassUntil: yearAfter(now) } : {}),
          paidMeetIds: c.plan === 'block' ? sql`array_append(${lifters.paidMeetIds}, ${meet.id}::uuid)` : existing.paidMeetIds,
          meetId: meet.id, flightId, blockStart,
          cornerToken: existing.cornerToken ?? newCornerToken(), joinedAt: existing.joinedAt ?? now,
        }).where(eq(lifters.id, existing.id));
      }
      await tx.delete(lifters).where(and(eq(lifters.id, p.id), isNull(lifters.email)));
      lifterId = existing.id;
    } else {
      const flightId = await placeInFlight(tx, meet.id, p.division, blockStart);
      await tx.update(lifters).set({
        email, joinEmail: null, joinMeetId: null, joinedAt: now, meetId: meet.id, flightId, blockStart,
        paidMeetIds: c.plan === 'block' ? [meet.id] : [],
        seasonPassUntil: c.plan === 'season' ? yearAfter(now) : null,
        cornerToken: p.cornerToken ?? newCornerToken(),
      }).where(eq(lifters.id, p.id));
      lifterId = p.id;
    }
    await tx.insert(checkouts).values({ sessionId: c.sessionId, pendingId: c.pendingId, lifterId, plan: c.plan, meetId: meet.id, paymentIntent: c.paymentIntent, alreadyIn, createdAt: now });
    await tx.insert(events).values({ kind: 'joined', detail: { lifter_id: lifterId, meet_id: meet.id, plan: c.plan, already_in: alreadyIn, existing: !!existing }, at: now });
    if (onFirst) await onFirst(tx, lifterId);
    return { lifterId, alreadyIn, first: true, paymentIntent: c.paymentIntent, refundedAt: null };
  });
}

/** Records a refund Stripe made (5.39's MONEY), or a refund that failed (ERRORS). */
export async function recordRefund(db: Db, sessionId: string, r: { ok: true; refundId: string } | { ok: false; error: string }, now = new Date()) {
  const [c] = await db.select().from(checkouts).where(eq(checkouts.sessionId, sessionId));
  if (r.ok) {
    // the webhook and /welcome may both refund (Stripe's idempotency key makes it one refund): one MONEY row
    const set = await db.update(checkouts).set({ refundedAt: now }).where(and(eq(checkouts.sessionId, sessionId), isNull(checkouts.refundedAt))).returning({ id: checkouts.sessionId });
    if (!set.length) return;
  }
  await db.insert(events).values({
    kind: r.ok ? 'stripe_refund' : 'stripe_refund_failed',
    detail: { session_id: sessionId, lifter_id: c?.lifterId ?? null, ...(r.ok ? { refund_id: r.refundId } : { error: r.error }) },
    at: now,
  });
}

/** /ops's MONEY rows: each already-in refund, newest first. */
export async function refundRows(db: Db, limit = 20) {
  return db.execute<{ at: Date; card_name: string | null; refund_id: string }>(sql`
    select e.at, l.card_name, e.detail->>'refund_id' as refund_id
    from ${events} e left join ${lifters} l on l.id = (e.detail->>'lifter_id')::uuid
    where e.kind = 'stripe_refund' order by e.at desc limit ${limit}`);
}

export async function refundFailures(db: Db) {
  const [r] = await db.execute<{ n: number }>(sql`select count(*)::int as n from ${events} where kind = 'stripe_refund_failed'`);
  return r.n;
}

// ---------- Welcome (5.14) ----------

export const SESSION_DAYS = [1, 3, 5]; // Mon, Wed, Fri: the plan's suggested days, until Settings (phase 8)

export async function welcomeData(db: Db, lifterId: string, now = new Date()) {
  const [l] = await db.select().from(lifters).where(and(eq(lifters.id, lifterId), isNull(lifters.deletedAt)));
  if (!l || !l.meetId || !l.flightId || !l.blockStart) return null;
  const [meet] = await db.select().from(meets).where(eq(meets.id, l.meetId));
  const [flight] = await db.select().from(flights).where(eq(flights.id, l.flightId));
  const mates = await db.select({ id: lifters.id, cardName: lifters.cardName, ageGroup: lifters.ageGroup })
    .from(lifters).where(and(eq(lifters.flightId, l.flightId), isNull(lifters.deletedAt)))
    .orderBy(asc(lifters.joinedAt), asc(lifters.createdAt));
  const today = easternDay(now);
  // her first session: the block's first Monday, or the next session day if she's joined after it began
  let first = l.blockStart > today ? l.blockStart : today;
  while (!SESSION_DAYS.includes(weekday(first))) first = addDays(first, 1);
  const [lastCheckout] = await db.select().from(checkouts).where(eq(checkouts.lifterId, l.id)).orderBy(desc(checkouts.createdAt)).limit(1);
  return {
    lifter: l, meet, flight,
    mates: mates.map(m => ({ id: m.id, firstName: m.cardName.split(' ')[0], ageGroup: m.ageGroup ?? 'Open' })),
    firstSession: first, sessionToday: first === today,
    // the refund line is for the payment she just made, not every later visit
    alreadyIn: !!lastCheckout?.alreadyIn && now.getTime() - lastCheckout.createdAt.getTime() < DAY_MS,
  };
}

/** Has she paid for this meet (the pages that need an account in a meet check it)? */
export const hasPaidFor = (l: { paidMeetIds: string[]; seasonPassUntil: string | null }, meetId: string, meetDay: string) =>
  l.paidMeetIds.includes(meetId) || (!!l.seasonPassUntil && l.seasonPassUntil >= meetDay);
