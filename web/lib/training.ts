// Training's data (plan 4, 5.15–5.19): her logged sessions read into web/lib/program.ts's shapes,
// and the writes a session makes (start, each set, the feel, the hurt answer, the judged set).
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { cheers, judgedSets, lifters, meets, sessions, sets } from '@/db/schema';
import type { CheerKind } from '@/lib/cheer-words';
import type { RepLight } from '@/db/schema';
import { easternDay } from '@/lib/next-block';
import { demoMeet, newCornerToken, cleanCardName, DEMO_HOME_WEIGHTS, DEMO_CAPS } from '@/lib/demo';
import {
  DAYS, blockStartFor, blockWeek, dayOn, finderNext, finderStart, meetPlan, nextDay, planSession, runScript,
  type Day, type DoneSession, type Feel, type Hurt, type JudgedRow, type LoggedRow, type Profile, type SessionPlan, type SetKind,
} from '@/lib/program';
import { LIFTS, type Units } from '@/lib/meet';
import program from '../../content/program.json';
import type { Lift } from '@/db/schema';

export type LifterRow = typeof lifters.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type SetRow = typeof sets.$inferSelect;

export const profileOf = (l: LifterRow): Profile => ({
  division: l.division as Profile['division'], units: l.units as Units, bar: l.barWeight, owned: l.homeWeights ?? [], carry: l.carry,
});

const toRow = (s: SetRow): LoggedRow => ({
  movement: s.movement, setNo: s.setNo, kind: s.kind as SetKind, weight: s.weight,
  repsTarget: s.repsTarget, repsDone: s.repsDone, feel: s.feel as Feel | null,
});

export type Training = {
  lifter: LifterRow;
  profile: Profile;
  /** every session row, done or not */
  rows: SessionRow[];
  setsBySession: Map<string, SetRow[]>;
  /** the done sessions, in program order */
  history: DoneSession[];
  judged: JudgedRow[];
};

export async function loadTraining(db: Db, lifterId: string): Promise<Training | null> {
  const [lifter] = await db.select().from(lifters).where(eq(lifters.id, lifterId));
  if (!lifter) return null;
  // a next block (5.32): the sessions and judged sets from before she joined it are the old block's
  const since = lifter.carry ? new Date(lifter.carry.since) : null;
  const rows = (await db.select().from(sessions).where(eq(sessions.lifterId, lifterId)).orderBy(asc(sessions.week), asc(sessions.day), asc(sessions.startedAt)))
    .filter(r => !since || (r.startedAt ?? r.doneAt ?? since) >= since);
  const ids = rows.map(r => r.id);
  const all = ids.length ? await db.select().from(sets).where(inArray(sets.sessionId, ids)).orderBy(asc(sets.setNo)) : [];
  const setsBySession = new Map<string, SetRow[]>();
  for (const s of all) setsBySession.set(s.sessionId, [...(setsBySession.get(s.sessionId) ?? []), s]);
  const history: DoneSession[] = rows.filter(r => r.doneAt).map(r => ({
    week: r.week, day: r.day, doneAt: r.doneAt!, hurt: (r.hurt ?? 'none') as Hurt, skippedFilm: r.skippedFilm,
    sets: (setsBySession.get(r.id) ?? []).map(toRow),
  }));
  const weekOf = new Map(rows.map(r => [r.id, r.week]));
  const js = (await db.select().from(judgedSets).where(eq(judgedSets.lifterId, lifterId)).orderBy(asc(judgedSets.createdAt)))
    .filter(j => !since || j.createdAt >= since);
  const judged: JudgedRow[] = js.map(j => ({
    movement: j.movement, weight: j.weight ?? 0, reps: j.reps, allWhite: j.allWhite, lights: j.lights,
    week: (j.sessionId && weekOf.get(j.sessionId)) || 0, at: j.createdAt,
  }));
  return { lifter, profile: profileOf(lifter), rows, setsBySession, history, judged };
}

/** Where she is in the block today (5.15). The demo has a session every day. */
export type TodayPlace =
  | { kind: 'before'; startsOn: string }
  | { kind: 'session'; week: number; day: Day; plan: SessionPlan; open: SessionRow | null }
  | { kind: 'rest'; week: number; next: { week: number; day: Day; on: string } | null; doneToday: SessionRow | null }
  | { kind: 'meet_week' }
  | { kind: 'after' };

export function todayPlace(t: Training, now = new Date()): TodayPlace {
  const start = t.lifter.blockStart;
  const today = easternDay(now);
  if (!start) return { kind: 'before', startsOn: today };
  const week = blockWeek(start, today);
  if (week === 0) return { kind: 'before', startsOn: start };
  if (week > 12) return { kind: 'after' };
  const doneToday = t.rows.find(r => r.doneAt && easternDay(r.doneAt) === today) ?? null;
  const days = t.lifter.sessionDays?.length ? t.lifter.sessionDays : [1, 3, 5];
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const nd = nextDay(week, t.history);
  const sessionToday = t.lifter.isDemo || dayOn(weekday, days) !== null;
  if (week === 12 && !nd) return { kind: 'meet_week' };
  if (nd && sessionToday && !doneToday) {
    const plan = planSession(t.profile, t.history, t.judged, week, nd);
    if (plan) {
      const open = t.rows.find(r => !r.doneAt && r.week === week && r.day === nd) ?? null;
      return { kind: 'session', week, day: nd, plan, open };
    }
  }
  return { kind: 'rest', week, next: nextSessionDay(t, week, today, days), doneToday };
}

/** Her next session after today: the next session weekday, and the session it will be. */
function nextSessionDay(t: Training, week: number, today: string, days: number[]) {
  const doneDays = new Set(t.history.filter(s => s.week === week).map(s => s.day));
  for (let k = 1; k <= 14; k++) {
    const on = new Date(Date.parse(`${today}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
    const w = blockWeek(t.lifter.blockStart!, on);
    if (w > 12) return null;
    if (!t.lifter.isDemo && dayOn(new Date(`${on}T00:00:00Z`).getUTCDay(), days) === null) continue;
    const d = w === week ? (w >= 12 ? (['A'] as Day[]) : DAYS).find(x => !doneDays.has(x)) : 'A';
    if (d) return { week: w, day: d, on };
  }
  return null;
}

/** Start (or reopen) today's session, so its sets can be logged. */
export async function startSession(db: Db, t: Training, week: number, day: Day, now = new Date()) {
  const open = t.rows.find(r => !r.doneAt && r.week === week && r.day === day);
  if (open) return open;
  // two starts at once: the unique index (0018) lets one in, and the other opens that one
  const [row] = await db.insert(sessions).values({ lifterId: t.lifter.id, week, day, scheduledFor: easternDay(now), startedAt: now })
    .onConflictDoNothing({ target: [sessions.lifterId, sessions.week, sessions.day], where: sql`done_at is null` }).returning();
  if (row) return row;
  const [won] = await db.select().from(sessions).where(and(eq(sessions.lifterId, t.lifter.id), eq(sessions.week, week), eq(sessions.day, day), isNull(sessions.doneAt)));
  if (won) return won;
  // the winner finished between the insert and the select: it's still the session (its page goes to Session done),
  // never a 500 (third fail's rulings)
  const [latest] = await db.select().from(sessions).where(and(eq(sessions.lifterId, t.lifter.id), eq(sessions.week, week), eq(sessions.day, day)))
    .orderBy(desc(sessions.startedAt)).limit(1);
  if (!latest) throw new Error('start_session: the conflicting row is gone'); // a row conflicted, so one exists
  return latest;
}

/** The plan for a session row: from what she'd done before it started. */
export function planFor(t: Training, row: SessionRow): SessionPlan | null {
  const before = row.doneAt ? t.history.filter(s => s.doneAt < row.doneAt!) : t.history;
  return planSession(t.profile, before, t.judged, row.week, row.day);
}

export type SetInput = { movement: string; setNo: number; kind: SetKind; weight: number | null; repsTarget: number | null; repsDone: number | null; feel?: Feel | null };

const isSetKind = (k: unknown): k is SetKind => typeof k === 'string' && ['work', 'workup', 'last', 'finder', 'too_heavy'].includes(k);
const isFeel = (f: unknown): f is Feel => f === 'easy' || f === 'right' || f === 'hard';
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
/** A count (set number, reps): a whole number, since its column is a smallint (NerdCider, 3ad5be0 fail 2) */
const whole = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) ? num(v, lo, hi) : null);

export function parseSet(b: Record<string, unknown>): SetInput | null {
  const movement = typeof b.movement === 'string' && /^[a-z_]{2,24}$/.test(b.movement) ? b.movement : null;
  const setNo = whole(b.setNo, 1, 20);
  if (!movement || setNo === null || !isSetKind(b.kind)) return null;
  // reps given but not a whole number from 0 to 50: refused, not dropped
  const repsDone = whole(b.repsDone, 0, 50), repsTarget = whole(b.repsTarget, 0, 50);
  if ((b.repsDone != null && repsDone === null) || (b.repsTarget != null && repsTarget === null)) return null;
  return { movement, setNo, kind: b.kind, weight: num(b.weight, 0, 2000), repsTarget, repsDone, feel: isFeel(b.feel) ? b.feel : null };
}

/**
 * The server's own say on a set (NerdCider, phase 7 check, item 1): the weight comes from the program,
 * never from the phone, since logged and judged sets feed her cap (3.8) and her next weights (4.3).
 * A set of a movement that isn't in this session, a set number past the plan, or a finder set the
 * finder wouldn't give is refused (null). The weight is the plan's for that set; a finder set's is
 * the finder's from her earlier answers this session; "Too heavy to start" is the finder's start.
 */
export function checkSet(t: Training, row: SessionRow, s: SetInput): SetInput | null {
  const plan = planFor(t, row);
  if (!plan) return null;
  let m = plan.moves.find(x => x.movement === s.movement);
  // 4.4 step 7: a Barbell deadlift on dumbbells can try the bar at the finder's start again
  if (!m && s.movement === 'deadlift') {
    // the dumbbell deadlift move has lift null (it isn't the competition lift), so it's found by barRetry alone
    // (NerdCider, 3ad5be0 fail 1)
    const dbs = plan.moves.find(x => x.barRetry);
    const start = dbs && finderStart(t.profile, 'deadlift');
    if (dbs && start != null) m = { ...dbs, movement: 'deadlift', lift: 'deadlift', finder: true, barRetry: false, sets: [{ kind: 'finder', reps: program.finder.reps, weight: start }] };
  }
  if (!m) return null;
  if (m.finder) {
    // "Too heavy to start" is only the Barbell deadlift's (4.4 step 7): on any other lift it's refused (3ad5be0 fail 3)
    if (s.kind === 'too_heavy') {
      const ok = s.setNo === 1 && m.lift === 'deadlift' && t.profile.division === 'barbell' && plan.week < 12;
      return ok ? { ...s, weight: m.sets[0].weight, repsDone: 0 } : null;
    }
    if (s.kind !== 'finder' || !m.lift) return null;
    const earlier = (t.setsBySession.get(row.id) ?? [])
      .filter(r => r.movement === s.movement && r.kind === 'finder' && r.setNo < s.setNo)
      .sort((a, b) => a.setNo - b.setNo);
    if (earlier.length !== s.setNo - 1) return null;
    const w = s.setNo === 1 ? m.sets[0].weight : finderNext(t.profile, m.lift, earlier.map(r => ({ weight: r.weight, feel: r.feel })));
    if (w === null) return null;
    return { ...s, weight: w, repsDone: s.repsDone === null ? null : Math.min(s.repsDone, program.finder.reps) };
  }
  // Q6 (ruled Dec 3, 11:50 PM): on the bar, "Too heavy to start" takes her back to dumbbells, before her first deadlift set
  if (s.kind === 'too_heavy') {
    const any = (t.setsBySession.get(row.id) ?? []).some(r => r.movement === 'deadlift');
    // a lightened session's one set (Q2) keeps it: on a day that hurts it's her honest way out (Playner, Dec 4)
    return m.movement === 'deadlift' && t.profile.division === 'barbell' && plan.week < 12 && s.setNo === 1 && !any
      ? { ...s, weight: m.sets[0].weight, repsTarget: null, repsDone: 0 } : null;
  }
  const want = m.sets[s.setNo - 1];
  if (!want || s.kind !== want.kind) return null;
  const most = want.kind === 'last' || want.reps === null ? 20 : want.reps;
  return { ...s, weight: want.weight, repsTarget: want.reps, repsDone: s.repsDone === null ? null : Math.min(s.repsDone, most) };
}

/** A judged set's movement and weight, from the session's plan (5.17): today's judged lift, at the weight
 *  of its last set; null when that movement isn't today's judged lift. */
export function judgedTarget(t: Training, row: SessionRow, movement: string): { movement: string; weight: number | null; most: number } | null {
  const plan = planFor(t, row);
  const m = plan?.judged ? plan.moves.find(x => x.lift === plan.judged && !x.finder) : null;
  if (!m || m.movement !== movement) return null;
  const last = m.sets[m.sets.length - 1];
  return { movement: m.movement, weight: last.weight, most: last.reps ?? 20 };
}

/** A session she can still log to: hers, and not finished more than a day ago. */
export async function ownSession(db: Db, lifterId: string, sessionId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(sessionId)) return null;
  const [row] = await db.select().from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.lifterId, lifterId)));
  return row ?? null;
}

/** Logs one set (or replaces it: a long-press correction). */
export async function logSet(db: Db, sessionId: string, s: SetInput) {
  // one row per set (0017): a second save of the same set, even at the same moment, replaces it; a save
  // with no feel keeps the feel already there (the tap's save landing after its feel's)
  const row = { sessionId, ...s, feel: s.feel ?? null };
  await db.insert(sets).values(row).onConflictDoUpdate({
    target: [sets.sessionId, sets.movement, sets.setNo],
    set: { weight: row.weight, repsTarget: row.repsTarget, repsDone: row.repsDone, kind: row.kind, feel: sql`coalesce(excluded.feel, ${sets.feel})` },
  });
}

/** "How did that feel?": stored on every working set of the movement. */
export async function logFeel(db: Db, sessionId: string, movement: string, feel: Feel) {
  await db.update(sets).set({ feel }).where(and(eq(sets.sessionId, sessionId), eq(sets.movement, movement), inArray(sets.kind, ['work', 'last'])));
}

export const HURTS: Hurt[] = ['none', 'knee', 'back', 'shoulder', 'hip_or_wrist', 'other'];

export async function finishSession(db: Db, sessionId: string, hurt: Hurt, now = new Date()) {
  await db.update(sessions).set({ doneAt: now, hurt }).where(eq(sessions.id, sessionId));
}

export async function skipFilm(db: Db, sessionId: string) {
  await db.update(sessions).set({ skippedFilm: true }).where(eq(sessions.id, sessionId));
}

/** A judged set saved, and what it did (5.17): `raised` when it raised her cap for that lift, in weeks 2–11; `cap` and
 *  `weight` are the lift's cap after it (Barbell: the cap is a weight; Home: reps, at `weight`). */
export async function saveJudged(db: Db, lifterId: string, sessionId: string, j: { movement: string; weight: number | null; lights: RepLight[]; clipKey?: string | null }) {
  const allWhite = j.lights.length > 0 && j.lights.every(l => l.call === 'white');
  const lift = (LIFTS as string[]).includes(j.movement) ? j.movement as Lift : null;
  const capOf = async () => {
    const t = lift && await loadTraining(db, lifterId);
    return t ? { plan: meetPlan(t.profile, t.history, t.judged)[lift!], week: t.rows.find(r => r.id === sessionId)?.week ?? 0 } : null;
  };
  const before = allWhite ? await capOf() : null;
  const [row] = await db.insert(judgedSets).values({ lifterId, sessionId, movement: j.movement, weight: j.weight, reps: j.lights.length, lights: j.lights, allWhite, clipKey: j.clipKey ?? null }).returning();
  const after = before ? await capOf() : null;
  const raised = !!before && !!after && after.week >= 2 && after.week <= 11 && after.plan.cap > before.plan.cap;
  return { ...row, raised, cap: after?.plan.cap ?? null, capWeight: after?.plan.weight ?? null };
}

/** "Keep this clip" (3.10): the judged set, if it's hers. */
export async function ownJudged(db: Db, lifterId: string, sessionId: string, judgedId: unknown) {
  if (typeof judgedId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(judgedId)) return null;
  const [row] = await db.select().from(judgedSets).where(and(eq(judgedSets.id, judgedId), eq(judgedSets.lifterId, lifterId), eq(judgedSets.sessionId, sessionId)));
  return row ?? null;
}

export async function keepJudgedClip(db: Db, judgedId: string, clipKey: string) {
  await db.update(judgedSets).set({ clipKey, clipOfferedAt: null }).where(eq(judgedSets.id, judgedId));
}

/** "Keep this clip" handed out its upload link (item 2's sweep finds it if the clip never comes). */
export async function offerJudgedClip(db: Db, judgedId: string, now = new Date()) {
  await db.update(judgedSets).set({ clipOfferedAt: now }).where(eq(judgedSets.id, judgedId));
}

/** Judged sets whose upload link went out and ran out with no `clip_done` (NerdCider, phase 7, item 2):
 *  whatever was put at their keys goes, and they're marked swept. */
export async function staleClipOffers(db: Db, now = new Date(), linkSeconds = 600, limit = 25) {
  const before = new Date(now.getTime() - (linkSeconds + 300) * 1000);
  return db.select({ id: judgedSets.id, lifterId: judgedSets.lifterId }).from(judgedSets)
    .where(and(isNull(judgedSets.clipKey), isNotNull(judgedSets.clipOfferedAt), lt(judgedSets.clipOfferedAt, before)))
    .limit(limit);
}

export async function markClipOfferSwept(db: Db, judgedId: string) {
  await db.update(judgedSets).set({ clipOfferedAt: null }).where(and(eq(judgedSets.id, judgedId), isNull(judgedSets.clipKey)));
}

/** How many judged sets a session has (a session films one, with "Film again"; item 2 bounds them). */
export async function judgedCount(db: Db, sessionId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(judgedSets).where(eq(judgedSets.sessionId, sessionId));
  return r?.n ?? 0;
}

/** "Try training" (phase 7): a demo lifter at week 1, block starting this Monday. */
export async function startTrainingDemo(db: Db, input: { cardName?: unknown; division?: unknown }, now = new Date()) {
  const division = input.division === 'home' ? 'home' : 'barbell';
  const meet = await demoMeet(db);
  const [lifter] = await db.insert(lifters).values({
    cardName: cleanCardName(input.cardName), division, isDemo: true, meetId: meet.id,
    homeWeights: division === 'home' ? DEMO_HOME_WEIGHTS : [], barWeight: division === 'barbell' ? 45 : null,
    blockStart: blockStartFor(1, easternDay(now)), cornerToken: newCornerToken(),
  }).returning();
  return lifter;
}

/**
 * "Jump to week <n>" (Me, demo only): moves her block back so this is week n, and fills the weeks
 * she skipped with a made-up history from the program itself (every answer "Just right", the
 * finder "Easily", "Easily", "Maybe", the day's judged lift all white from week 2), climbing to the demo
 * meet's caps and holding there (5.36), so week 12's openers are the demo meet's.
 */
export async function jumpToWeek(db: Db, t: Training, week: number, now = new Date()) {
  if (!t.lifter.isDemo) throw new Error('demo only');
  const w = Math.max(1, Math.min(12, Math.floor(week)));
  const today = easternDay(now);
  const start = blockStartFor(w, today);
  // What she really did before week w stays, so a jump carries her own weights forward; sessions from
  // week w on, and any she started but didn't finish, go. The weeks she skipped are filled in by script.
  const keep = new Set(t.rows.filter(r => r.doneAt && r.week < w).map(r => r.id));
  const goIds = t.rows.filter(r => !keep.has(r.id)).map(r => r.id);
  const kept = t.history.filter(h => h.week < w);
  const keptJudged = t.judged.filter(j => j.week > 0 && j.week < w);
  await db.transaction(async tx => {
    if (goIds.length) {
      await tx.delete(judgedSets).where(and(eq(judgedSets.lifterId, t.lifter.id), inArray(judgedSets.sessionId, goIds)));
      await tx.delete(sessions).where(inArray(sessions.id, goIds));
    }
    await tx.update(lifters).set({ blockStart: start }).where(eq(lifters.id, t.lifter.id));
    if (w === 1) return;
    const at = (wk: number, day: Day) => new Date(Date.parse(`${start}T17:00:00Z`) + ((wk - 1) * 7 + { A: 0, B: 2, C: 4 }[day]) * 86_400_000);
    // the sessions she kept move with the block, so none of them reads as done today
    for (const r of t.rows.filter(x => keep.has(x.id))) {
      const when = at(r.week, r.day as Day);
      await tx.update(sessions).set({ startedAt: when, doneAt: when, scheduledFor: when.toISOString().slice(0, 10) }).where(eq(sessions.id, r.id));
      await tx.update(judgedSets).set({ createdAt: when }).where(eq(judgedSets.sessionId, r.id));
    }
    // 5.36, ruled Dec 3: the made-up history climbs to the demo meet's caps and holds there, so week 12 lands on its openers
    const capAt = t.profile.division === 'home' ? DEMO_CAPS.home.weights : t.profile.units === 'lb' ? DEMO_CAPS.barbell : undefined;
    const run = runScript(t.profile, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: DEMO_CAPS.home.reps, judge: true, capAt }, 1, w - 1, { history: kept, judged: keptJudged }, at);
    for (const s of run.history.slice(kept.length)) {
      const [row] = await tx.insert(sessions).values({ lifterId: t.lifter.id, week: s.week, day: s.day, scheduledFor: s.doneAt.toISOString().slice(0, 10), startedAt: s.doneAt, doneAt: s.doneAt, hurt: 'none' }).returning();
      if (s.sets.length) await tx.insert(sets).values(s.sets.map(r => ({ sessionId: row.id, ...r })));
      const js = run.judged.slice(keptJudged.length).filter(j => j.at.getTime() === s.doneAt.getTime());
      if (js.length) await tx.insert(judgedSets).values(js.map(j => ({ lifterId: t.lifter.id, sessionId: row.id, movement: j.movement, weight: j.weight, reps: j.reps, lights: j.lights, allWhite: j.allWhite, createdAt: j.at })));
    }
  });
}

export async function meetOf(db: Db, l: LifterRow) {
  if (!l.meetId) return null;
  const [m] = await db.select().from(meets).where(eq(meets.id, l.meetId));
  return m ?? null;
}


/** "YOUR FLIGHT THIS WEEK" (5.15): up to 10 flightmates, first names, which of this week's three
 *  sessions each has done. The demo shows the demo flight's six, done as far as the weekday. */
export type FlightWeekRow = { id: string; name: string; done: boolean[]; doneToday: boolean; you: boolean };

export async function flightWeek(db: Db, l: LifterRow, week: number, now = new Date()): Promise<FlightWeekRow[]> {
  const first = (s: string) => s.trim().split(/\s+/)[0] || s;
  const today = easternDay(now);
  if (l.isDemo || !l.flightId) {
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
    const { DEMO_FLIGHT_NAMES } = await import('@/lib/demo-flight');
    return DEMO_FLIGHT_NAMES.map((name, i) => {
      const done = [0, 2, 4].map((d, k) => weekday > d || (weekday === d && (i + k) % 3 !== 0));
      return { id: `demo-${i}`, name, done, doneToday: [0, 2, 4].includes(weekday) && (i + [0, 2, 4].indexOf(weekday)) % 3 !== 0, you: false };
    });
  }
  const mates = await db.select({ id: lifters.id, cardName: lifters.cardName }).from(lifters)
    .where(and(eq(lifters.flightId, l.flightId), isNull(lifters.deletedAt))).orderBy(asc(lifters.joinedAt)).limit(10);
  const ids = mates.map(m => m.id);
  const rows = ids.length ? await db.select({ lifterId: sessions.lifterId, day: sessions.day, doneAt: sessions.doneAt }).from(sessions)
    .where(and(inArray(sessions.lifterId, ids), eq(sessions.week, week), isNotNull(sessions.doneAt))) : [];
  return mates.map(m => {
    // a lifter back for a next block (5.32) has the same week numbers from her old block: only this block's count
    const mine = rows.filter(r => r.lifterId === m.id && (!l.blockStart || !r.doneAt || easternDay(r.doneAt) >= l.blockStart));
    return {
      id: m.id, name: first(m.cardName), you: m.id === l.id,
      done: DAYS.map(d => mine.some(r => r.day === d)),
      doneToday: mine.some(r => r.doneAt && easternDay(r.doneAt) === today),
    };
  });
}

/** Meet weekend's first day: the meet's own dates, or for a demo block, Friday of week 12. */
export function meetWeekend(l: LifterRow, meet: { opensAt: Date | null; closesAt: Date | null } | null): { opens: string; closes: string } | null {
  if (meet?.opensAt && meet.closesAt) return { opens: easternDay(meet.opensAt), closes: easternDay(meet.closesAt) };
  if (!l.blockStart) return null;
  const day = (n: number) => new Date(Date.parse(`${l.blockStart}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return { opens: day(81), closes: day(82) };
}

/** "Cheers received" on a session done (5.18): oldest first. A demo session's cheers come from the
 *  demo flight, by the clock since she finished, and nothing is written. */
export async function sessionCheers(db: Db, l: LifterRow, row: SessionRow, now = new Date()): Promise<{ id: string; name: string; kind: CheerKind }[]> {
  if (l.isDemo) {
    const { DEMO_FLIGHT_NAMES } = await import('@/lib/demo-flight');
    const since = row.doneAt ? (now.getTime() - row.doneAt.getTime()) / 1000 : 0;
    const made: [number, number, CheerKind][] = [[6, 0, 'strong'], [18, 2, 'white_lights'], [40, 4, 'see_you']];
    return made.filter(([s]) => since >= s).map(([, i, kind]) => ({ id: `demo-${i}`, name: DEMO_FLIGHT_NAMES[i], kind }));
  }
  const rows = await db.select({ id: cheers.id, kind: cheers.kind, card: lifters.cardName }).from(cheers)
    .innerJoin(lifters, eq(lifters.id, cheers.fromLifterId))
    .where(and(eq(cheers.sessionId, row.id), eq(cheers.toLifterId, l.id))).orderBy(asc(cheers.createdAt));
  return rows.map(r => ({ id: r.id, name: r.card.trim().split(/\s+/)[0], kind: r.kind }));
}
