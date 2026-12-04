// Training's words (plan 4, 5.15–5.19): movement names from content/movements.json, the set lines,
// and the plan's sentences. The Playner owns the words.
import movements from '../../content/movements.json';
import type { LiftIconName } from '@/components/chrome';
import type { Day, Hurt, PlannedMove, Profile } from '@/lib/program';
import { homeWeightsLine, loadingLine } from '@/lib/stage/meet-words';

type M = { kind: string; name?: string; homeName?: string; howto?: string[]; text?: string };
const MOVES = movements as Record<string, M>;
const NB = ' ';

/** The content key for a movement in her division: Home's squat is the goblet squat, and so on. */
export function contentKey(division: Profile['division'], movement: string): string {
  if (division !== 'home') return movement;
  return ({ squat: 'goblet_squat', bench: 'overhead_press', deadlift: 'home_deadlift', box_squat: 'goblet_box_squat' } as Record<string, string>)[movement] ?? movement;
}

export function moveName(division: Profile['division'], movement: string): string {
  const m = MOVES[contentKey(division, movement)];
  if (!m) return movement;
  return (division === 'home' && m.homeName) || m.name || movement;
}

export function moveIcon(division: Profile['division'], movement: string): LiftIconName | null {
  const home = division === 'home';
  switch (movement) {
    case 'squat': case 'box_squat': return home ? 'goblet-squat' : 'squat';
    case 'bench': return home ? 'overhead-press' : 'bench';
    case 'deadlift': case 'db_deadlift': return home ? 'kettlebell-deadlift' : 'deadlift';
    case 'floor_press': return 'floor-press';
    default: return null;
  }
}

export const weightWords = (w: number | null, units: string) => (w === null ? '' : `${w}${NB}${units}`);

/** "3 × 5 · 95 lb" (5.15's list, 5.18's list). Home's last set reads "+ a last set". */
export function setsLine(p: Profile, m: PlannedMove): string {
  if (m.finder) return `Finding your weight · from ${weightWords(m.sets[0].weight, p.units)}`;
  const work = m.sets.filter(s => s.kind === 'work');
  const reps = work[0]?.reps ?? m.sets[0]?.reps;
  const w = work[0]?.weight ?? null;
  const last = m.sets.some(s => s.kind === 'last') ? ' + a last set' : '';
  const up = m.sets.some(s => s.kind === 'workup') ? ', after warm-up triples' : '';
  const base = `${work.length}${NB}×${NB}${reps}${last}${up}`;
  if (w === null) return m.movement === 'db_deadlift' ? `${base} · light dumbbells` : base;
  return `${base} · ${weightWords(w, p.units)}`;
}

/** Under the weight: the loading line (Barbell) or which dumbbells (Home). */
export function loadWords(p: Profile, m: PlannedMove, w: number): string {
  if (m.movement === 'floor_press') return homeWeightsLine(w, p.units, 'bench', 'pair');
  if (p.division === 'home') {
    const kind = p.owned.find(o => o.weight === w && (m.lift !== 'bench' || o.kind === 'pair'))?.kind;
    return homeWeightsLine(w, p.units, m.lift ?? m.movement, kind);
  }
  return loadingLine('barbell', w, p.units);
}

/** The how-to lines. A Home lifter who presses one kettlebell gets the bell's words (Q1, ruled Dec 4); the drawings stay the pair's. */
export const howTo = (division: Profile['division'], movement: string, bell = false) => {
  const m = MOVES[contentKey(division, movement)] as { howto?: string[]; bellHowto?: string[] } | undefined;
  return (bell && division === 'home' && m?.bellHowto) || m?.howto || [];
};
export const warmupText = (k: string) => MOVES[k]?.text ?? '';

export const TODAY_WORDS = {
  eyebrow: (w: number, d: Day) => `WEEK ${w} · SESSION ${d}`,
  /** "Today: <first main lift> and <second>"; week 12 names every lift that day (The Playner, Dec 4) */
  title: (names: string[]) => `Today: ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '')}`,
  minutes: (n: number) => `About ${n} minutes.`,
  start: 'Start session',
  resume: 'Back to my session',
  restTitle: 'Rest day',
  rest: (day: string) => `Walk, stretch, and eat some protein. Your next session is ${day}.`,
  restLast: 'Walk, stretch, and eat some protein. That was your last session of the block.',
  countdownEyebrow: 'MEET WEEKEND',
  days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
  flight: 'YOUR FLIGHT THIS WEEK',
  meetWeekTitle: 'Meet week',
  meetWeekCard: 'Choose your openers by Thursday.',
  recipeProtein: (g: number) => `${g} g protein a serving`,
  openRecipe: 'Open recipe',
  beforeTitle: 'Your block starts Monday',
  before: (day: string) => `Your first session is ${day}.`,
};

export const SESSION_WORDS = {
  warmTitle: 'Warm up',
  warmDone: 'Done warming up',
  of: (n: number, m: number) => `${n} OF ${m}`,
  howTo: 'How to do it',
  setButton: (k: number, reps: number | null) => (reps === null ? `Set ${k}: as many as you can` : `Set ${k}: ${reps} reps`),
  lastSetHelp: 'Last set: as many good reps as you can. Stop when you could still do 2 more.',
  howMany: 'How many did you do?',
  rest: (s: number, clock: string) => `Rest about ${s >= 120 ? `${s / 60} min` : `${s} s`}. ${clock}`,
  feelQ: 'How did that feel?',
  feels: { easy: 'Easy', right: 'Just right', hard: 'Hard' },
  finderQ: 'Could you do 3 more?',
  finders: { easy: 'Easily', right: 'Maybe', hard: 'No' },
  finderSet: (k: number, reps: number) => `Set ${k}: ${reps} reps`,
  tooHeavy: 'Too heavy to start',
  /** 4.4 step 7 (CT-ITEM-10; phase 7's note, item 6): in kg, 95 reads 40 kg */
  tooHeavyNote: (u: 'lb' | 'kg') => `We’ll switch you to the bar once you can pull ${u === 'kg' ? '40 kg' : '95'} for 8. Try it any session.`,
  /** NerdCider's Q6, ruled Dec 3, 11:50 PM: after "Maybe" or "No" on the bar retry */
  barNow: (u: 'lb' | 'kg') => `You pulled ${u === 'kg' ? '40 kg' : '95'} for 8, so your deadlift is on the bar now. Too heavy? Tap “Too heavy to start” any time.`,
  tryBar: (w: string) => `Try the bar at ${w}`,
  tempo: 'Lower for a slow count of 3.',
  next: 'Next',
  hurtTitle: 'Anything hurt?',
  hurts: { none: 'No, all good', knee: 'Knee', back: 'Lower back', shoulder: 'Shoulder', hip_or_wrist: 'Hip or wrist', other: 'Something else' } as Record<Hurt, string>,
  finish: 'Finish session',
  finishing: 'Finishing',
  hurtSentence: 'Thank you for telling us. We’ve made next time lighter. Sharp pain, swelling, or pain that’s still there tomorrow: stop and check with a doctor before you lift again.',
  continue: 'Continue',
  because: {
    knee: 'Your knee: squats go to a chair or box behind you today, at the same weight.',
    back: 'Your lower back: 20% lighter today.',
    back_twice: 'Your lower back, twice: a glute bridge instead of deadlifts this week.',
    shoulder: 'Your shoulder: a floor press this week, 20% lighter.',
    hip_or_wrist: 'Your hip or wrist: 10% lighter today.',
    other: 'You said something hurt: 10% lighter today.',
    missed_twice: 'Missed reps twice in a row: 10% lighter.',
  },
  saveFailed: 'That didn’t save. Check your connection and tap again.',
};

export const DONE_WORDS = {
  eyebrow: 'SESSION DONE',
  title: (name: string) => `Nice work, ${name}.`,
  body: 'Your flight can see you finished.',
  cheers: 'Cheers received',
  cheered: (name: string, cheer: string) => `${name} cheered: ${cheer}`,
  back: 'Back to Today',
  /** look 5.14c §2, small marks in lists */
  marksLabel: (up: number, n: number) => `${up} of ${n} ${n === 1 ? 'rep' : 'reps'} back up`,
};

export const PROGRESS_WORDS = {
  title: 'Progress',
  ifEyebrow: 'IF MEET DAY WERE TODAY',
  total: (n: number, unit: string) => `${n}${NB}${unit}`,
  homeTotal: (n: number, unit: string) => `${n}${NB}${unit} lifted`,
  ifSmall: 'If all nine attempts were good, up to your caps.',
  best: (w: string, date: string) => `Best judged: ${w} · ${date}`,
  notYet: 'Not judged yet',
  openersEyebrow: 'SUGGESTED OPENERS',
  opener: (lift: string, w: string) => `${lift} opener: ${w}`,
  empty: 'Your chart starts after your first session.',
};

export const ME_WORDS = {
  title: 'Me',
  jumpEyebrow: 'DEMO',
  jump: (n: number) => `Jump to week ${n}`,
  jumpHelp: 'The demo fills the weeks before with made-up sessions, every one “Just right”.',
  jumping: 'Jumping',
};

/** The judged set (5.17): the stage's words and the result. Lights per rep, or the Barbell bench's marks. */
export const JUDGED_WORDS = {
  /** Home weeks 8–11's open last set: the HUD counts her reps */
  repHud: (n: number) => `REP ${n}`,
  done: 'Done',
  whites: (k: number, n: number) => `${k} of ${n} reps with white lights.`,
  allWhite: 'All white.',
  allWhiteBarbell: (w: string) => `All white. You can lift up to ${w} on meet day.`,
  allWhiteHome: (n: number, w: string) => `All white. ${n} reps at ${w} is now yours for meet day.`,
  backs: (k: number, n: number) => `${k} of ${n} reps back up on the call.`,
  allBack: 'Every rep back up.',
  allBackCap: (w: string) => `Every rep back up. You can bench up to ${w} on meet day.`,
  benchSmall: 'Your phone calls the bench and counts your reps. At the meet, the referee bot judges every bench.',
  lampsLabel: (n: number) => `${n === 1 ? 'Your rep' : `Your ${n} reps`}, left to right`,
  repLabel: (k: number, call: 'white' | 'red' | 'close') => `Rep ${k}, ${call === 'white' ? 'white light' : call === 'red' ? 'red light' : 'too close to call'}`,
  markLabel: (k: number, up: boolean) => `Rep ${k}, ${up ? 'back up' : 'not back up'}`,
  keep: 'Keep this clip',
  // ruled Dec 3, 7:45 PM (5.17)
  keeping: 'Keeping your clip…',
  kept: 'Clip kept.',
  keepFailed: 'Couldn’t keep the clip. Check your connection and try again.',
  noRep: 'We didn’t see a rep. Try again when you’re ready.',
};

/**
 * The result's line under the lamps or marks (5.17). `cap`: the server's answer, when the set raised her cap for that
 * lift in weeks 2–11 (Barbell: the cap's weight; Home: the cap's reps at `weight`).
 */
export function judgedLines(o: {
  division: 'barbell' | 'home'; bench: boolean; units: string;
  calls: ('white' | 'red' | 'close')[]; raised: { cap: number; weight: number | null } | null;
}): { line: string; all: string | null; small: string | null } {
  const n = o.calls.length, k = o.calls.filter(c => c === 'white').length;
  const all = n > 0 && k === n;
  const w = (x: number | null) => weightWords(x, o.units);
  if (o.bench) {
    return {
      line: JUDGED_WORDS.backs(k, n),
      all: all ? (o.raised ? JUDGED_WORDS.allBackCap(w(o.raised.cap)) : JUDGED_WORDS.allBack) : null,
      small: JUDGED_WORDS.benchSmall,
    };
  }
  const allLine = !all ? null : !o.raised ? JUDGED_WORDS.allWhite
    : o.division === 'barbell' ? JUDGED_WORDS.allWhiteBarbell(w(o.raised.cap)) : JUDGED_WORDS.allWhiteHome(o.raised.cap, w(o.raised.weight));
  return { line: JUDGED_WORDS.whites(k, n), all: allLine, small: null };
}
