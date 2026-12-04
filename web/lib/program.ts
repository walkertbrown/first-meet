// The training program (plan section 4): what a session holds, and how the weights move. Pure
// functions over her logged sessions, so /today, /session, /progress and the 12-week scripted
// test (tests/unit/program.test.ts) all read the same rules. The numbers are content/program.json.
//
// Movement keys in `sets.movement`: `squat`, `bench` and `deadlift` are the three meet lifts in
// both divisions (Home shows them as the goblet squat, the overhead press and the deadlift), so
// the meet's caps (web/lib/meet.ts) read training sets as they are. The swaps are `box_squat`
// (4.6 "Knee"), `floor_press` (4.6 "Shoulder") and `db_deadlift` (4.4 "Too heavy to start");
// the accessories are `row`, `split_squat` and `glute_bridge`.
import program from '../../content/program.json';
import type { HomeWeight, Lift, RepLight } from '@/db/schema';
import {
  LIFTS, barWeight, barbellCap, barbellOpener, bigStep, homeCap, homeWeightChoices, smallStep,
  type JudgedSet, type LoggedSet, type Units,
} from '@/lib/meet';

export const PROGRAM = program;
export type Day = 'A' | 'B' | 'C';
export const DAYS: Day[] = ['A', 'B', 'C'];
export const WEEKS = 12;
export type Feel = 'easy' | 'right' | 'hard';
export type Hurt = 'none' | 'knee' | 'back' | 'shoulder' | 'hip_or_wrist' | 'other';
/** A set's kind (`sets.kind`): a working set, a week-11 work-up triple, the Home last set (as
 *  many good reps as she can), a finder set (4.4), or "Too heavy to start". */
export type SetKind = 'work' | 'workup' | 'last' | 'finder' | 'too_heavy';

export type Profile = { division: 'barbell' | 'home'; units: Units; bar?: number | null; owned: HomeWeight[] };

/** One logged set, as `sets` stores it. For a finder set, `feel` is her answer to "Could you do
 *  3 more?": easy = "Easily", right = "Maybe", hard = "No". */
export type LoggedRow = {
  movement: string; setNo: number; kind: SetKind; weight: number | null;
  repsTarget: number | null; repsDone: number | null; feel: Feel | null;
};
export type DoneSession = { week: number; day: Day; doneAt: Date; hurt: Hurt | null; skippedFilm?: boolean; sets: LoggedRow[] };
export type JudgedRow = { movement: string; weight: number; reps: number; allWhite: boolean; lights: RepLight[]; week: number; at: Date };

export type PlannedSet = { kind: SetKind; reps: number | null; weight: number | null };
export type PlannedMove = {
  /** the `sets.movement` key */
  movement: string;
  /** the meet lift it trains, or null for an accessory */
  lift: Lift | null;
  sets: PlannedSet[];
  restS: number;
  /** week 1: the finder (4.4) runs set by set, from the first set's weight */
  finder?: boolean;
  /** Home past 15 reps with no heavier weight (4.3): "Lower for a slow count of 3" */
  tempo?: boolean;
  /** Barbell deadlift on dumbbells (4.4 step 7): she can try the bar at the finder's start again */
  barRetry?: boolean;
  /** why the weight or the movement changed from her last answer (4.6) */
  because?: 'knee' | 'back' | 'back_twice' | 'shoulder' | 'hip_or_wrist' | 'other' | 'missed_twice';
};
export type SessionPlan = { week: number; day: Day; moves: PlannedMove[]; judged: Lift | null; minutes: number };

const round = (n: number) => Math.round(n * 1000) / 1000;
const floorTo = (n: number, step: number) => round(Math.floor(n / step + 1e-9) * step);
const dayIndex = (d: Day) => DAYS.indexOf(d);
const order = (a: { week: number; day: Day; doneAt: Date }, b: { week: number; day: Day; doneAt: Date }) =>
  a.week - b.week || dayIndex(a.day) - dayIndex(b.day) || a.doneAt.getTime() - b.doneAt.getTime();

export const barOf = (p: Profile) => p.bar ?? barWeight(p.units);
/** 4.4 step 1: the deadlift's first finder set on the bar: the bar and two 25s (95 lb), 40 kg in kg. */
export const deadliftStart = (p: Profile) => {
  const s = program.finder.deadliftStart[p.units];
  return Math.max(s, barOf(p));
};
const loadableFloor = (p: Profile, w: number) => Math.max(barOf(p), floorTo(w, program.barbell.loadable[p.units]));

// ---------- Home: the weights she owns ----------

/** The weights she can use for a lift (3.3): any weight for the goblet squat and the deadlift; a
 *  pair for the overhead press. Lightest first. */
export function usable(lift: Lift, owned: HomeWeight[]): number[] {
  const ws = owned.filter(o => lift !== 'bench' || o.kind === 'pair').map(o => o.weight);
  return [...new Set(ws)].sort((a, b) => a - b);
}
export const nextOwned = (lift: Lift, w: number, owned: HomeWeight[]) => usable(lift, owned).find(x => x > w + 1e-9) ?? null;
/** The heaviest owned weight at or under `w`, else the lightest. */
export function ownedFloor(lift: Lift, w: number, owned: HomeWeight[]): number | null {
  const u = usable(lift, owned);
  if (!u.length) return null;
  return [...u].reverse().find(x => x <= w + 1e-9) ?? u[0];
}
/** Pairs only, at or under `w` per hand; null when she has none that light (4.6's floor press). */
const pairAtOrUnder = (w: number, owned: HomeWeight[]) =>
  [...usable('bench', owned)].reverse().find(x => x <= w + 1e-9) ?? null;

// ---------- the week's sets × reps ----------

type BarbellWeek = (typeof program.barbell.weeks)[number];
type HomeWeek = (typeof program.home.weeks)[number];
const barbellWeek = (w: number): BarbellWeek | null => program.barbell.weeks.find(x => w >= x.from && w <= x.to) ?? null;
const homeWeek = (w: number): HomeWeek | null => program.home.weeks.find(x => w >= x.from && w <= x.to) ?? null;

// ---------- where each lift stands: her answers so far, folded in order ----------

export type LiftState = {
  /** her working weight (Barbell: on the bar; Home: one weight, as she holds it) */
  weight: number | null;
  /** Home: reps a set */
  reps: number;
  tempo: boolean;
  found: boolean;
  /** Barbell deadlift: "Too heavy to start", until 95 feels easy */
  dumbbells: boolean;
  missed: number;
  /** Barbell: the last working weight in weeks 1–7, for the 108% step (4.5) */
  week7: number | null;
  started8: boolean;
};

/** 4.4: the working weight from a finder's answers, set by set. */
export function finderResult(rows: { weight: number | null; feel: Feel | null }[]): number | null {
  const fs = rows.filter(r => r.weight !== null);
  if (!fs.length) return null;
  const last = fs[fs.length - 1];
  if (last.feel === 'hard') return fs.length > 1 ? fs[fs.length - 2].weight : last.weight;
  return last.weight;
}

/** 4.4: the weight of the next finder set, or null when the finder is done (at most 5 sets). */
export function finderNext(p: Profile, lift: Lift, rows: { weight: number | null; feel: Feel | null }[]): number | null {
  const fs = rows.filter(r => r.weight !== null);
  const last = fs[fs.length - 1];
  if (!last || last.feel !== 'easy' || fs.length >= program.finder.maxSets) return null;
  if (p.division === 'home') return nextOwned(lift, last.weight!, p.owned);
  return round(last.weight! + smallStep(lift, p.units));
}

/** The finder's first weight (4.4 step 1). */
export function finderStart(p: Profile, lift: Lift): number | null {
  if (p.division === 'home') return usable(lift, p.owned)[0] ?? null;
  return lift === 'deadlift' ? deadliftStart(p) : barOf(p);
}

const freshState = (): LiftState => ({ weight: null, reps: program.home.startReps, tempo: false, found: false, dumbbells: false, missed: 0, week7: null, started8: false });

/** Which of a session's lifts the previous session's hurt answer lightened (4.6), so their
 *  answers don't move the weight. */
function lightened(prevHurt: Hurt | null | undefined, lift: Lift): boolean {
  if (prevHurt === 'back') return lift === 'squat' || lift === 'deadlift';
  return prevHurt === 'hip_or_wrist' || prevHurt === 'other';
}

/** The 108% step (4.5): weeks 8–10 start at 108% of her week-7 weight, rounded down to the lift's small step. */
export const step108 = (p: Profile, lift: Lift, week7: number) =>
  Math.max(barOf(p), floorTo((program.barbell.weeks[1].startPercentOfWeek7! / 100) * week7, smallStep(lift, p.units)));

function foldLift(p: Profile, lift: Lift, history: DoneSession[]): LiftState {
  const s = freshState();
  const hs = [...history].sort(order);
  hs.forEach((sess, i) => {
    const rows = sess.sets.filter(r => r.movement === lift || (lift === 'deadlift' && r.movement === 'db_deadlift'));
    if (!rows.length) return;
    if (rows.some(r => r.kind === 'too_heavy')) { s.dumbbells = true; s.found = true; return; }
    const finder = rows.filter(r => r.kind === 'finder');
    if (finder.length) {
      const w = finderResult(finder);
      if (w !== null) { s.weight = w; s.found = true; s.dumbbells = false; s.reps = program.home.startReps; s.tempo = false; s.missed = 0; }
      return;
    }
    if (sess.week >= 12 || s.dumbbells) return;
    const work = rows.filter(r => r.kind === 'work' && r.movement === lift);
    if (!work.length) return;
    if (s.weight === null) s.weight = work[0].weight;
    if (p.division === 'barbell' && sess.week >= 8 && !s.started8) {
      s.started8 = true;
      if (s.week7 !== null) s.weight = step108(p, lift, s.week7);
    }
    if (lightened(hs[i - 1]?.hurt, lift)) return;
    const missed = work.some(r => (r.repsDone ?? 0) < (r.repsTarget ?? 0));
    const feel = work.find(r => r.feel)?.feel ?? null;
    if (p.division === 'barbell') foldBarbell(p, lift, s, missed, feel);
    else foldHome(p, lift, s, missed, feel, sess.week);
    if (p.division === 'barbell' && sess.week <= 7) s.week7 = work[work.length - 1].weight;
  });
  return s;
}

function foldBarbell(p: Profile, lift: Lift, s: LiftState, missed: boolean, feel: Feel | null) {
  if (s.weight === null) return;
  if (missed) {
    s.missed += 1;
    if (s.missed >= 2) { s.weight = loadableFloor(p, s.weight * (1 - program.hurt.missedTwiceDrop)); s.missed = 0; }
    return;
  }
  s.missed = 0;
  if (feel === 'easy') s.weight = round(s.weight + bigStep(lift, p.units));
  else if (feel === 'right') s.weight = round(s.weight + smallStep(lift, p.units));
}

function foldHome(p: Profile, lift: Lift, s: LiftState, missed: boolean, feel: Feel | null, week: number) {
  if (s.weight === null) return;
  const h = program.home;
  if (missed) {
    s.missed += 1;
    if (s.missed >= 2) { s.weight = ownedFloor(lift, s.weight * (1 - program.hurt.missedTwiceDrop), p.owned); s.reps = h.startReps; s.tempo = false; s.missed = 0; }
    return;
  }
  s.missed = 0;
  const heavier = () => {
    const n = nextOwned(lift, s.weight!, p.owned);
    if (n !== null) { s.weight = n; s.reps = h.startReps; s.tempo = false; return; }
    // 4.3: no heavier weight: a rep a set past the range top, up to 15, then the slow lowering
    if (s.reps < h.noHeavierTop) s.reps += 1;
    else s.tempo = true;
  };
  if (week >= 8) {
    // weeks 8–11 (4.3, ruled Dec 3): the working sets are at most 8 reps and the last set grows her score.
    // "Easy" moves to the next owned weight at the same reps; "Just right" adds a rep up to 8, then the
    // next owned weight. With no heavier weight, they stay at 8.
    const top = homeWeek(week)!.maxWorkingReps ?? h.startReps;
    s.reps = Math.min(s.reps, top);
    s.tempo = false;
    const up = () => { const n = nextOwned(lift, s.weight!, p.owned); if (n !== null) s.weight = n; };
    if (feel === 'easy') up();
    else if (feel === 'right') { if (s.reps < top) s.reps += 1; else up(); }
    return;
  }
  if (feel === 'easy') heavier();
  else if (feel === 'right') {
    if (s.reps < h.rangeTop) s.reps += 1;
    else heavier();
  }
}

export function liftStates(p: Profile, history: DoneSession[]): Record<Lift, LiftState> {
  return Object.fromEntries(LIFTS.map(l => [l, foldLift(p, l, history)])) as Record<Lift, LiftState>;
}

// ---------- caps and openers from her training (3.8, 3.8a) ----------

export function trainingAsCapSets(history: DoneSession[], judged: JudgedRow[]): { judged: JudgedSet[]; logged: LoggedSet[] } {
  const logged: LoggedSet[] = [];
  for (const s of history) {
    for (const r of s.sets) {
      if (r.weight === null || !r.repsDone || r.kind === 'too_heavy' || r.kind === 'finder') continue;
      if (!(LIFTS as string[]).includes(r.movement)) continue;
      logged.push({ movement: r.movement, weight: r.weight, reps: r.repsDone, week: s.week, at: s.doneAt });
    }
  }
  const js: JudgedSet[] = judged.map(j => ({ ...j }));
  const last = new Map<string, JudgedSet>();
  for (const j of js) {
    const k = `${j.movement}:${j.week}`;
    const b = last.get(k);
    if (!b || j.at > b.at) last.set(k, j);
  }
  for (const j of last.values()) j.lastSetOfWeek = true;
  return { judged: js, logged };
}

export type MeetPlanLift = { cap: number; capJudged: boolean; capAt: Date | null; weight: number; reps: number | null; opener: number };

/** Her caps and suggested openers as of now (3.8 Barbell, 3.8a Home). */
export function meetPlan(p: Profile, history: DoneSession[], judged: JudgedRow[]): Record<Lift, MeetPlanLift> {
  const { judged: js, logged } = trainingAsCapSets(history, judged);
  return Object.fromEntries(LIFTS.map(lift => {
    if (p.division === 'barbell') {
      const c = barbellCap(lift, js, logged, p.units, barOf(p));
      const o = barbellOpener(c.weight, lift, p.units, barOf(p));
      return [lift, { cap: c.weight, capJudged: c.judged, capAt: c.at, weight: o, reps: null, opener: o }];
    }
    const w = homeWeightChoices(lift, js, logged, p.owned).best?.weight ?? usable(lift, p.owned)[0] ?? 0;
    const c = homeCap(lift, w, js, logged);
    const opener = c.reps >= 2 ? Math.max(1, Math.min(Math.floor(0.9 * c.reps), c.reps - 1)) : 1;
    return [lift, { cap: c.reps, capJudged: c.judged, capAt: c.at, weight: w, reps: c.reps, opener }];
  })) as Record<Lift, MeetPlanLift>;
}

// ---------- the session ----------

/** 4.6 "that week" (Shoulder; Lower back twice): her next three sessions, whatever day she answers (ruled Dec 3). */
export const THAT_WEEK_SESSIONS = 3;
const ordinal = (week: number, day: Day) => (week - 1) * DAYS.length + dayIndex(day);

/** 4.6: what the hurt answers before this session change. `hs` is every session done, in order;
 *  `week`/`day` is the session being planned. "That week" (Shoulder; Lower back twice) is her next
 *  three sessions after the answer; another such answer in that time starts three more. A session
 *  planned further ahead than her next one counts the sessions between as done. */
function hurtEffects(hs: DoneSession[], week: number, day: Day) {
  const prev = hs[hs.length - 1];
  const ahead = prev ? Math.max(1, ordinal(week, day) - ordinal(prev.week, prev.day)) : 1;
  // sessions still covered after each answer; an answer given inside a window of its own kind starts three more
  let shoulderLeft = 0, backLeft = 0;
  hs.forEach((s, i) => {
    const inShoulder = shoulderLeft > 0, inBack = backLeft > 0;
    if (inShoulder) shoulderLeft--;
    if (inBack) backLeft--;
    if (s.hurt === 'shoulder') shoulderLeft = THAT_WEEK_SESSIONS;
    if (s.hurt === 'back' && (hs[i - 1]?.hurt === 'back' || inBack)) backLeft = THAT_WEEK_SESSIONS;
  });
  // the sessions between her next one and the planned one use up the window too
  const shoulderWeek = shoulderLeft - (ahead - 1) > 0;
  const backTwiceWeek = backLeft - (ahead - 1) > 0;
  return {
    knee: prev?.hurt === 'knee',
    back: prev?.hurt === 'back',
    backTwiceWeek,
    shoulderWeek,
    other: prev?.hurt === 'hip_or_wrist' || prev?.hurt === 'other' ? prev.hurt : null,
  };
}

const accessory = (movement: string): PlannedMove => ({
  movement, lift: null, restS: program.restSeconds.accessory,
  sets: Array.from({ length: program.accessory.sets }, () => ({ kind: 'work' as const, reps: program.accessory.reps, weight: null })),
});

/**
 * Session `day` of week `week` (4.2, 4.3), from her answers so far. Week 12 has Monday only (A):
 * two sets at each opener; B and C are rest (null).
 */
export function planSession(p: Profile, history: DoneSession[], judged: JudgedRow[], week: number, day: Day): SessionPlan | null {
  if (week >= 12 && day !== 'A') return null;
  const hs = [...history].sort(order);
  const fx = hurtEffects(hs, week, day);
  const states = liftStates(p, hs);
  const moves: PlannedMove[] = [];
  const main = { restS: program.restSeconds.main };

  if (week >= 12) {
    const plan = meetPlan(p, hs, judged);
    for (const lift of LIFTS) {
      const m = plan[lift];
      const reps = p.division === 'barbell' ? program.barbell.weeks[3].reps : Math.max(1, Math.floor(m.cap / 2));
      moves.push({ movement: lift, lift, ...main, sets: [0, 1].map(() => ({ kind: 'work' as const, reps, weight: p.division === 'barbell' ? m.opener : m.weight })) });
    }
    return { week, day, moves, judged: judgedLift(day, moves, fx.shoulderWeek), minutes: program.minutes.session };
  }

  for (const key of program.days[day]) {
    if (!(LIFTS as string[]).includes(key)) { moves.push(accessory(key)); continue; }
    const lift = key as Lift;
    const st = states[lift];
    // week 1, or a lift she hasn't found yet: the finder (4.4)
    if (!st.found) {
      const w = finderStart(p, lift);
      moves.push({ movement: lift, lift, ...main, finder: true, sets: [{ kind: 'finder', reps: program.finder.reps, weight: w }] });
      continue;
    }
    // 4.6 swaps first: they change the movement for that session or that week
    if (lift === 'bench' && fx.shoulderWeek) {
      const pressed = st.weight ?? 0;
      const perHand = p.division === 'barbell' ? pressed * (1 - program.hurt.floorPressDrop) / 2 : pressed * (1 - program.hurt.floorPressDrop);
      const w = pairAtOrUnder(perHand, p.owned);
      if (w !== null) moves.push({ ...movesFor(p, lift, week, st, w), movement: 'floor_press', lift: null, because: 'shoulder' });
      continue;
    }
    if (lift === 'deadlift' && fx.backTwiceWeek) { moves.push({ ...accessory('glute_bridge'), because: 'back_twice' }); continue; }
    if (lift === 'deadlift' && st.dumbbells) {
      moves.push({ ...movesFor(p, lift, week, st, null), movement: 'db_deadlift', lift: null, barRetry: true });
      continue;
    }
    // 4.4 step 8: a later week-1 session with this lift's weight found does week 2's sets
    const wk = week === 1 ? 2 : week;
    let w = plannedWeight(p, lift, wk, st);
    let because: PlannedMove['because'];
    if (fx.back && (lift === 'squat' || lift === 'deadlift')) { w = lighter(p, lift, w, program.hurt.backDrop); because = 'back'; }
    else if (fx.other) { w = lighter(p, lift, w, program.hurt.otherDrop); because = fx.other; }
    const m = movesFor(p, lift, wk, st, w);
    if (because) m.because = because;
    if (lift === 'squat' && fx.knee) { m.movement = 'box_squat'; m.lift = null; m.because = 'knee'; }
    moves.push(m);
  }
  return { week, day, moves, judged: week === 1 ? null : judgedLift(day, moves, fx.shoulderWeek), minutes: program.minutes.session };
}

/** 4.7: the day's judged lift (A squat, B deadlift, C the press), when it's in today's session;
 *  in a shoulder week, day C judges the squat. */
function judgedLift(day: Day, moves: PlannedMove[], shoulderWeek: boolean): Lift | null {
  const has = (l: Lift) => moves.some(m => m.lift === l && !m.finder);
  let want = program.judged[day] as Lift;
  if (want === 'bench' && shoulderWeek) want = 'squat';
  if (has(want)) return want;
  return LIFTS.find(has) ?? null;
}

function lighter(p: Profile, lift: Lift, w: number | null, drop: number): number | null {
  if (w === null) return null;
  return p.division === 'barbell' ? loadableFloor(p, w * (1 - drop)) : ownedFloor(lift, w * (1 - drop), p.owned);
}

/** The weight for this week (4.5): her working weight, or weeks 8–10's 108% start on Barbell. */
function plannedWeight(p: Profile, lift: Lift, week: number, st: LiftState): number | null {
  if (p.division === 'barbell' && week >= 8 && !st.started8 && st.week7 !== null) return step108(p, lift, st.week7);
  return st.weight;
}

/** The sets for a main lift this week at weight `w` (4.2, 4.3). */
function movesFor(p: Profile, lift: Lift, week: number, st: LiftState, w: number | null): PlannedMove {
  const base = { movement: lift as string, lift: lift as Lift | null, restS: program.restSeconds.main };
  if (p.division === 'barbell') {
    const bw = barbellWeek(Math.max(2, week))!;
    const n = lift === 'deadlift' ? bw.deadliftSets : bw.sets;
    const sets: PlannedSet[] = [];
    for (const pct of bw.workUpPercents ?? []) sets.push({ kind: 'workup', reps: bw.reps, weight: w === null ? null : loadableFloor(p, (w * pct) / 100) });
    for (let i = 0; i < n; i++) sets.push({ kind: 'work', reps: bw.reps, weight: w });
    return { ...base, sets };
  }
  const hw = homeWeek(Math.max(2, week))!;
  const reps = 'maxWorkingReps' in hw && hw.maxWorkingReps ? Math.min(st.reps, hw.maxWorkingReps) : st.reps;
  const sets: PlannedSet[] = Array.from({ length: hw.sets }, () => ({ kind: 'work' as const, reps, weight: w }));
  if ('lastSet' in hw && hw.lastSet) sets.push({ kind: 'last', reps: null, weight: w });
  return { ...base, sets, ...(st.tempo ? { tempo: true } : {}) };
}

// ---------- the calendar ----------

/** Her week of the block (1–12), from the Monday it starts, by the Eastern date; 0 before it starts, 13 after. */
export function blockWeek(blockStart: string, today: string): number {
  const d = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${blockStart}T00:00:00Z`)) / 86_400_000;
  if (d < 0) return 0;
  return Math.min(WEEKS + 1, Math.floor(d / 7) + 1);
}

/** The session day letter for a weekday (0 = Sunday), from her three session days; null on a rest day. */
export function dayOn(weekday: number, sessionDays: number[] = program.sessionDays): Day | null {
  const ds = [...sessionDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // Monday first
  const i = ds.indexOf(weekday);
  return i < 0 ? null : DAYS[i];
}

/** The next session she hasn't done in `week`, or null when the week's are all done. */
export function nextDay(week: number, history: DoneSession[]): Day | null {
  const done = new Set(history.filter(s => s.week === week).map(s => s.day));
  const days = week >= 12 ? (['A'] as Day[]) : DAYS;
  return days.find(d => !done.has(d)) ?? null;
}

/** The Monday a block starts for week `week` to be this week: today's Monday, `week − 1` weeks back. */
export function blockStartFor(week: number, today: string): string {
  const t = new Date(`${today}T00:00:00Z`);
  const monday = new Date(t.getTime() - (((t.getUTCDay() + 6) % 7) * 86_400_000));
  return new Date(monday.getTime() - (week - 1) * 7 * 86_400_000).toISOString().slice(0, 10);
}

// ---------- a scripted run (the 12-week test, and the demo's "Jump to week") ----------

export type Script = {
  /** the finder's answers per lift (4.4) */
  finder: Feel[];
  feel: Feel;
  /** Home's last set, weeks 8–11 */
  lastSetReps: number;
  /** judge the day's lift, all white, from week 2 */
  judge?: boolean;
  /**
   * The demo (5.36, ruled Dec 3): the weight each lift climbs to and then holds (Barbell: the cap; Home: the
   * meet weight, at 12 reps). Answers that would pass it are "Maybe" (the finder) or "Hard". Barbell's weeks
   * 8–10 start at 108% of week 7, over the cap: a judged set over it has a red last rep, so it never raises her cap.
   */
  capAt?: Record<Lift, number>;
};

/** The red a made-up judged set over the demo's cap gets on its last rep (the bench's is its mark, 5.17). */
const OVER_CAP_REASON: Record<Lift, string> = { squat: 'depth', bench: 'not_back_up', deadlift: 'no_lockout' };

/** 5.36: whether the scripted lifter holds this lift where it is rather than answer "Just right". */
function holds(p: Profile, lift: Lift, week: number, m: PlannedMove, target: number): boolean {
  const w = m.sets[m.sets.length - 1].weight ?? 0;
  if (p.division === 'barbell') return w >= target || w + smallStep(lift, p.units) > target;
  const reps = m.sets[0].reps ?? 0;
  const top = week >= 8 ? (homeWeek(week)!.maxWorkingReps ?? program.home.startReps) : program.home.rangeTop;
  const next = nextOwned(lift, w, p.owned);
  return reps >= top && (next === null || next > target);
}

/** Every session from week `from` through week `to`, done the scripted way. Returns the history
 *  with the new sessions and judged sets added. */
export function runScript(p: Profile, script: Script, from: number, to: number, start: { history: DoneSession[]; judged: JudgedRow[] }, at: (week: number, day: Day) => Date) {
  const history = [...start.history];
  const judged = [...start.judged];
  const plans: SessionPlan[] = [];
  for (let week = from; week <= to; week++) {
    for (const day of DAYS) {
      // a session she already did stays as she did it (the demo's "Jump to week")
      if (history.some(h => h.week === week && h.day === day)) continue;
      const plan = planSession(p, history, judged, week, day);
      if (!plan) continue;
      plans.push(plan);
      const when = at(week, day);
      const sets: LoggedRow[] = [];
      for (const m of plan.moves) {
        if (m.finder) {
          let w = m.sets[0].weight;
          const rows: LoggedRow[] = [];
          for (let k = 0; w !== null && k < program.finder.maxSets; k++) {
            let feel = script.finder[k] ?? 'right';
            if (script.capAt && feel === 'easy') {
              const nx = finderNext(p, m.lift!, [...rows, { weight: w, feel: 'easy' as const }]);
              if (nx !== null && nx > script.capAt[m.lift!]) feel = 'right';
            }
            rows.push({ movement: m.movement, setNo: k + 1, kind: 'finder', weight: w, repsTarget: program.finder.reps, repsDone: program.finder.reps, feel });
            w = finderNext(p, m.lift!, rows);
          }
          sets.push(...rows);
          continue;
        }
        const feel = script.capAt && m.lift && holds(p, m.lift, week, m, script.capAt[m.lift]) ? 'hard' : script.feel;
        m.sets.forEach((s, k) => sets.push({
          movement: m.movement, setNo: k + 1, kind: s.kind, weight: s.weight,
          repsTarget: s.reps, repsDone: s.reps ?? script.lastSetReps, feel,
        }));
      }
      history.push({ week, day, doneAt: when, hurt: 'none', sets });
      if (script.judge && plan.judged && week >= 2 && week <= 11) {
        const m = plan.moves.find(x => x.lift === plan.judged)!;
        const last = m.sets[m.sets.length - 1];
        const reps = last.reps ?? script.lastSetReps;
        const over = !!script.capAt && p.division === 'barbell' && (last.weight ?? 0) > script.capAt[plan.judged];
        const lights: RepLight[] = Array.from({ length: reps }, (_, k) => (over && k === reps - 1 ? { call: 'red' as const, reason: OVER_CAP_REASON[plan.judged!] } : { call: 'white' as const, reason: null }));
        judged.push({ movement: plan.judged, weight: last.weight ?? 0, reps, allWhite: !over, lights, week, at: when });
      }
    }
  }
  return { history, judged, plans };
}
