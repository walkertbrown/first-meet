// Flight (plan 5.21; look 5.8): her flight's page. Who's in it, this week's three session dots,
// Cheer on today's finishers, the cheers she got, and on meet weekend each flightmate's nine.
// No messages, no profiles, no photos.
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, cheers, flights, lifters, sessions } from '@/db/schema';
import { CHEER_KINDS, CHEERS, type CheerKind, type CheerResult } from '@/lib/cheers';
import { easternDay } from '@/lib/next-block';
import { nineRow, type RowCell } from '@/lib/platform-view';
import { flightWeek, type LifterRow } from '@/lib/training';

export const FLIGHT_WORDS = {
  title: (n: number) => `Flight ${n}`,
  body: (k: number, division: 'barbell' | 'home', started: string) =>
    `${k} ${k === 1 ? 'woman' : 'women'} in ${division === 'home' ? 'Home' : 'Barbell'}, started ${started}.`,
  empty: (n: number) => `You’re the first in Flight ${n}. Others join as they sign up this week.`,
  cheersEyebrow: 'CHEERS FOR YOU',
  noCheers: 'No cheers yet. They show here when your flight cheers a session.',
  cheer: 'Cheer',
  cheered: (kind: CheerKind) => `Cheered: ${CHEERS[kind]}`,
  flightTimeEyebrow: 'FLIGHT TIME',
  flightTimeLink: 'Pick your flight time',
} as const;

export type FlightMate = {
  id: string; name: string; initials: string; ageGroup: string | null; you: boolean;
  done: boolean[];
  /** today's finished session, when she can cheer it; null: no Cheer button */
  cheerSession: string | null;
  /** the cheer she already sent on it */
  cheered: CheerKind | null;
  /** meet weekend: her nine */
  nine: RowCell[] | null;
};

export type FlightPage = {
  number: number; division: 'barbell' | 'home'; started: string | null;
  mates: FlightMate[];
  cheers: { id: string; name: string; kind: CheerKind }[];
  weekend: boolean; meetWeek: boolean; demo: boolean;
};

const first = (s: string) => s.trim().split(/\s+/)[0] || s;
export const initialsOf = (s: string) => s.trim().split(/\s+/).slice(0, 2).map(w => [...w][0]?.toUpperCase() ?? '').join('') || '?';
const DEMO_AGE = ['30–34', '35–39', '40–44', '45–49', '35–39', '40–44'];

/** "Dec 1, 2026" in Eastern time, from a YYYY-MM-DD day. */
export const startedWords = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export async function flightPage(db: Db, l: LifterRow, week: number, opts: { weekend: boolean; meetWeek: boolean }, now = new Date()): Promise<FlightPage> {
  const today = easternDay(now);
  const rows = await flightWeek(db, l, week, now);
  if (l.isDemo || !l.flightId) {
    // the demo flight (5.36): the six made-up flightmates; nothing is saved
    return {
      number: 12, division: l.division, started: l.blockStart, demo: true, ...opts, cheers: [],
      mates: [
        ...rows.map((r, i) => ({ id: r.id, name: r.name, initials: initialsOf(r.name), ageGroup: DEMO_AGE[i] ?? null, you: false, done: r.done, cheerSession: r.doneToday ? r.id : null, cheered: null, nine: null })),
        { id: l.id, name: first(l.cardName), initials: initialsOf(l.cardName), ageGroup: l.ageGroup, you: true, done: [false, false, false], cheerSession: null, cheered: null, nine: null },
      ],
    };
  }
  const [f] = await db.select().from(flights).where(eq(flights.id, l.flightId));
  const ids = rows.map(r => r.id);
  const info = ids.length ? await db.select({ id: lifters.id, cardName: lifters.cardName, ageGroup: lifters.ageGroup }).from(lifters).where(inArray(lifters.id, ids)) : [];
  // today's finished sessions, one per flightmate (the last one)
  const todays = ids.length ? await db.select({ id: sessions.id, lifterId: sessions.lifterId, doneAt: sessions.doneAt }).from(sessions)
    .where(and(inArray(sessions.lifterId, ids), eq(sessions.week, week))).orderBy(asc(sessions.doneAt)) : [];
  const todayOf = new Map<string, string>();
  for (const s of todays) if (s.doneAt && easternDay(s.doneAt) === today) todayOf.set(s.lifterId, s.id);
  const sent = todayOf.size ? await db.select({ sessionId: cheers.sessionId, kind: cheers.kind }).from(cheers)
    .where(and(eq(cheers.fromLifterId, l.id), inArray(cheers.sessionId, [...todayOf.values()]))) : [];
  let nines = new Map<string, RowCell[]>();
  if (opts.weekend && l.meetId && ids.length) {
    const as = await db.select().from(attempts).where(and(eq(attempts.meetId, l.meetId), inArray(attempts.lifterId, ids)));
    nines = new Map(ids.map(id => [id, nineRow(as.filter(a => a.lifterId === id), null)]));
  }
  const mates = rows.map(r => {
    const i = info.find(x => x.id === r.id);
    const sid = r.you ? null : todayOf.get(r.id) ?? null;
    return {
      id: r.id, name: r.name, initials: initialsOf(i?.cardName ?? r.name), ageGroup: i?.ageGroup ?? null, you: r.you,
      done: r.done, cheerSession: sid, cheered: (sent.find(c => c.sessionId === sid)?.kind ?? null) as CheerKind | null,
      nine: nines.get(r.id) ?? null,
    };
  });
  return {
    number: f?.number ?? 0, division: (f?.division ?? l.division) as 'barbell' | 'home', started: f?.blockStart ?? l.blockStart,
    mates, cheers: await cheersForYou(db, l.id), demo: false, ...opts,
  };
}

/** "CHEERS FOR YOU": the last 10 cheers on her training sessions, newest first. */
export async function cheersForYou(db: Db, lifterId: string, limit = 10) {
  const rows = await db.select({ id: cheers.id, kind: cheers.kind, card: lifters.cardName }).from(cheers)
    .innerJoin(lifters, eq(lifters.id, cheers.fromLifterId))
    .where(and(eq(cheers.toLifterId, lifterId), isNull(cheers.attemptId), isNull(lifters.deletedAt)))
    .orderBy(desc(cheers.createdAt)).limit(limit);
  return rows.map(r => ({ id: r.id, name: first(r.card), kind: r.kind as CheerKind }));
}

/**
 * POST /api/training/cheer {session_id, kind}: she cheers a flightmate's session finished today
 * (5.21). One cheer per session from her; never her own; only her own flight's.
 */
export async function sendSessionCheer(db: Db, from: Pick<LifterRow, 'id' | 'cardName' | 'flightId' | 'isDemo'>, body: { session_id?: unknown; kind?: unknown }, now = new Date()): Promise<CheerResult> {
  const kind = body.kind as CheerKind;
  if (!CHEER_KINDS.includes(kind)) return { status: 400, error: 'which cheer?' };
  if (from.isDemo && typeof body.session_id === 'string' && /^demo-\d$/.test(body.session_id)) return { status: 200, kind };
  if (!from.flightId || typeof body.session_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.session_id)) return { status: 404, error: 'no such session' };
  const [s] = await db.select({ id: sessions.id, lifterId: sessions.lifterId, doneAt: sessions.doneAt, flightId: lifters.flightId, deletedAt: lifters.deletedAt })
    .from(sessions).innerJoin(lifters, eq(lifters.id, sessions.lifterId)).where(eq(sessions.id, body.session_id));
  if (!s || s.deletedAt || s.flightId !== from.flightId || s.lifterId === from.id || !s.doneAt || easternDay(s.doneAt) !== easternDay(now)) return { status: 404, error: 'no such session' };
  const [row] = await db.insert(cheers).values({ kind, fromLifterId: from.id, toLifterId: s.lifterId, sessionId: s.id })
    .onConflictDoNothing().returning({ id: cheers.id });
  if (!row) return { status: 409, error: 'already cheered' };
  return { status: 200, kind };
}
