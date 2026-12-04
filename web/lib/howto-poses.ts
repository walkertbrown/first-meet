// The how-to drawings' poses (plan 5.16 "How to do it", 4.1 warm-up; look 7, Imagery, "How-to
// drawings"). Each frame sits on the look's grid: a 0 0 120 120 viewBox with the floor at y = 108.
// The side-on figures face right and are built from the look's segment lengths, so every pose is
// the same body: head r 7 (outline only, sitting on the top of the torso), torso 34, thigh 26,
// shin 26, upper arm 18, forearm 16, one straight line per segment. Knees and elbows are placed by
// two-segment reach (`reach`), so a limb is always its true length. The overhead press alone is
// front-on, drawn to the look's own coordinates at 0.8.
//
// Pure data: the component (components/howto.tsx) draws it, and tests/unit/howto.test.ts measures it.

export type P = [number, number];
export type Part = 'torso' | 'thigh' | 'shin' | 'upper' | 'fore' | 'foot' | 'front';
/** One straight line of the body. `front`: drawn after the weights, with a thin chalk edge. */
export type Seg = { a: P; b: P; part: Part; front?: boolean };
export type Weight = { kind: 'plate' | 'dumbbell' | 'kettlebell'; at: P; upright?: boolean; scale?: number };
/** A movement cue: a dashed curve (quadratic, from → to, bent through `via`), with an open arrowhead at `to`. */
export type Cue = { from: P; via: P; to: P };
export type Frame = {
  view: 'side' | 'front';
  segs: Seg[];
  head: P;
  headR: number;
  /** Benches, boxes and chairs, as plain-line path data. */
  props: string[];
  weights: Weight[];
  cues: Cue[];
};

export const LEN = { torso: 34, thigh: 26, shin: 26, upper: 18, fore: 16 } as const;
export const FLOOR = 108;
const HEAD_R = 7;
/** The head sits on the top of the torso: its centre one radius past it. */
const NECK = HEAD_R;

const r1 = (n: number) => Math.round(n * 100) / 100;
const pt = (x: number, y: number): P => [r1(x), r1(y)];
/** The point `len` from `o` at `deg` clockwise from straight up (0 = up, 90 = forward, she faces right). */
export const at = (o: P, len: number, deg: number): P => {
  const t = (deg * Math.PI) / 180;
  return [o[0] + len * Math.sin(t), o[1] - len * Math.cos(t)];
};
/**
 * The middle joint of a two-segment limb from `a` to `b` (lengths l1 then l2). `side` +1 bends the
 * joint clockwise of the a→b line as seen on screen: a leg from the ankle up to the hip gets its
 * knee in front, for a figure facing right; −1 bends it the other way. Throws when the limb can't
 * reach, so a pose can never quietly stretch a segment.
 */
export function reach(a: P, b: P, l1: number, l2: number, side: 1 | -1): P {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d > l1 + l2 + 1e-9) throw new Error(`limb can't reach: ${d.toFixed(2)} > ${l1 + l2}`);
  const x = (d * d + l1 * l1 - l2 * l2) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return [a[0] + (dx * x) / d - side * h * (dy / d), a[1] + (dy * x) / d + side * h * (dx / d)];
}

type Arm = { hand: P; side: 1 | -1; front?: boolean } | { upper: number; fore: number; front?: boolean };
type Leg = { ankle: P; side: 1 | -1; foot?: 'flat' | 'toes' | 'none' };
type FigSpec = {
  /** The near leg: ankle on the floor (or wherever), knee placed by reach. */
  leg: Leg;
  /** The far leg, when it isn't hidden behind the near one. */
  leg2?: Leg;
  hip: P;
  /** The torso's angle, clockwise from straight up. */
  torso: number;
  /** The head's angle from the shoulder; defaults to the torso's. */
  head?: number;
  arm?: Arm;
  arm2?: Arm;
};

/** The body as segments, with every length exact. Lengths are measured before rounding to 0.01. */
function fig(s: FigSpec): { segs: Seg[]; head: P } {
  const segs: Seg[] = [];
  const legSegs = (l: Leg) => {
    const knee = reach(l.ankle, s.hip, LEN.shin, LEN.thigh, l.side);
    segs.push({ a: pt(...l.ankle), b: pt(...knee), part: 'shin' }, { a: pt(...knee), b: pt(...s.hip), part: 'thigh' });
    const foot = l.foot ?? 'flat';
    if (foot === 'flat') segs.push({ a: pt(l.ankle[0] - 3, FLOOR - 1), b: pt(l.ankle[0] + 9, FLOOR - 1), part: 'foot' });
    if (foot === 'toes') segs.push({ a: pt(...l.ankle), b: pt(l.ankle[0] + 7, FLOOR - 1), part: 'foot' });
  };
  if (s.leg2) legSegs(s.leg2);
  legSegs(s.leg);
  const shoulder = at(s.hip, LEN.torso, s.torso);
  segs.push({ a: pt(...s.hip), b: pt(...shoulder), part: 'torso' });
  const armSegs = (arm: Arm) => {
    let elbow: P, hand: P;
    if ('hand' in arm) {
      hand = arm.hand;
      elbow = reach(shoulder, hand, LEN.upper, LEN.fore, arm.side);
    } else {
      elbow = at(shoulder, LEN.upper, arm.upper);
      hand = at(elbow, LEN.fore, arm.fore);
    }
    segs.push({ a: pt(...shoulder), b: pt(...elbow), part: 'upper', front: arm.front }, { a: pt(...elbow), b: pt(...hand), part: 'fore', front: arm.front });
  };
  if (s.arm2) armSegs(s.arm2);
  if (s.arm) armSegs(s.arm);
  const head = at(shoulder, NECK, s.head ?? s.torso);
  return { segs, head: pt(...head) };
}

const frame = (f: { segs: Seg[]; head: P }, extra: Partial<Omit<Frame, 'segs' | 'head'>> = {}): Frame => ({
  view: 'side', headR: HEAD_R, props: [], weights: [], cues: [], ...f, ...extra,
});

/** Where a straight-standing figure's joints fall, feet at x. */
const standHip = (x: number): P => [x, FLOOR - LEN.shin - LEN.thigh];
/** Hands, from an arm drawn by angles (for placing a weight in a hand). */
const handAt = (shoulder: P, upper: number, fore: number) => at(at(shoulder, LEN.upper, upper), LEN.fore, fore);
const shoulderOf = (hip: P, torso: number) => at(hip, LEN.torso, torso);

// ---------- props, as plain lines ----------
/** A flat bench, pad top at y, from x0 to x1. */
const bench = (x0: number, x1: number, y: number) => `M${x0} ${y}H${x1}M${x0 + 6} ${y}V${FLOOR}M${x1 - 6} ${y}V${FLOOR}`;
/** A box (or a chair seat) behind her: top at y, from x0 to x1. */
const box = (x0: number, x1: number, y: number) => `M${x0} ${FLOOR}V${y}H${x1}V${FLOOR}`;

// ---------- the side-on lifts ----------

/** Puts the torso in front of a weight (drawn after it, with the thin chalk edge). */
const torsoInFront = (f: { segs: Seg[]; head: P }) => ({ ...f, segs: f.segs.map((s) => (s.part === 'torso' ? { ...s, front: true } : s)) });

/**
 * Barbell squat: the bar across her upper back, its plate behind her, so the torso and head are
 * drawn over the plate. No arms, as in the squat icon.
 */
function squatFrames(withBox: boolean): Frame[] {
  const x = 52;
  const plateOn = (hip: P, torso: number) => pt(...at(shoulderOf(hip, torso), 7, torso - 135));
  const stand = torsoInFront(fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip: standHip(x), torso: 0 }));
  const plateUp = plateOn(standHip(x), 0);
  // the bottom: shins forward, hips back and below the knees, the chest over the feet
  const hip: P = withBox ? [38, 88] : [40.5, 90];
  const lean = withBox ? 40 : 37;
  const low = torsoInFront(fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip, torso: lean, head: lean - 8 }));
  const plateLow = plateOn(hip, lean);
  const props = withBox ? [box(14, 36, 92)] : [];
  const cue: Cue = withBox ? { from: [30, 46], via: [10, 58], to: [18, 78] } : { from: [32, 46], via: [12, 60], to: [22, 82] };
  return [
    frame(stand, { props, weights: [{ kind: 'plate', at: plateUp }] }),
    frame(low, { props, weights: [{ kind: 'plate', at: plateLow }], cues: [cue] }),
    frame(stand, { props, weights: [{ kind: 'plate', at: plateUp }] }),
  ];
}

/** Goblet squat: one dumbbell held upright against her chest, hands at its top end, elbows down under it. */
function gobletFrames(withBox: boolean): Frame[] {
  const x = 50;
  const arm = (torso: number) => ({ upper: torso + 145, fore: torso });
  // the dumbbell hangs from her hands, its centre 7 below them along the torso
  const bell = (hip: P, torso: number) => {
    const a = arm(torso);
    return pt(...at(handAt(shoulderOf(hip, torso), a.upper, a.fore), 7, torso + 180));
  };
  const pose = (hip: P, torso: number, head: number) => fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip, torso, head, arm: arm(torso) });
  const up = pose(standHip(x), 0, 0);
  const dbUp = bell(standHip(x), 0);
  const hip: P = withBox ? [37, 88] : [39, 91];
  const lean = 20;
  const low = pose(hip, lean, lean - 10);
  const dbLow = bell(hip, lean);
  const props = withBox ? [box(12, 35, 92)] : [];
  const cue: Cue = withBox ? { from: [32, 52], via: [12, 62], to: [18, 80] } : { from: [34, 52], via: [14, 64], to: [22, 84] };
  const db = (at: P): Weight => ({ kind: 'dumbbell', at, upright: true });
  return [
    frame(up, { props, weights: [db(dbUp)] }),
    frame(low, { props, weights: [db(dbLow)], cues: [cue] }),
    frame(up, { props, weights: [db(dbUp)] }),
  ];
}

/** Barbell bench press: on her back on a bench, head to the left, feet flat on the floor. */
function benchFrames(): Frame[] {
  const hip: P = [70, 80];
  const torso = 270; // shoulder to the left of the hip
  const shoulder = shoulderOf(hip, torso);
  const leg: Leg = { ankle: [94, FLOOR], side: 1 };
  const top = pt(shoulder[0] + 3, shoulder[1] - 33.8);
  const chest = pt(...at(at(shoulder, LEN.upper, 108), LEN.fore, 0));
  const props = [bench(16, 84, 86)];
  const up = fig({ leg, hip, torso, head: 270, arm: { hand: top, side: -1, front: true } });
  const low = fig({ leg, hip, torso, head: 270, arm: { upper: 108, fore: 0, front: true } });
  return [
    frame(up, { props, weights: [{ kind: 'plate', at: top }] }),
    frame(low, { props, weights: [{ kind: 'plate', at: chest }], cues: [{ from: [60, 34], via: [72, 44], to: [70, 58] }] }),
    frame(up, { props, weights: [{ kind: 'plate', at: top }] }),
  ];
}

/** Floor press: on her back on the floor, knees bent, a dumbbell in each hand. */
function floorPressFrames(): Frame[] {
  const y = FLOOR - HEAD_R; // the head rests on the floor
  const hip: P = [68, y];
  const torso = 270;
  const shoulder = shoulderOf(hip, torso);
  const leg: Leg = { ankle: [90, FLOOR], side: 1 };
  // elbows on the floor beside her, forearms straight up
  const elbowDown = pt(shoulder[0] + Math.sqrt(LEN.upper ** 2 - 5 ** 2), FLOOR - 2);
  const handDown = pt(elbowDown[0], elbowDown[1] - LEN.fore);
  const handUp = pt(...at(shoulder, LEN.upper + LEN.fore - 0.01, 6));
  const down = fig({ leg, hip, torso, head: 270, arm: { hand: handDown, side: 1, front: true } });
  const up = fig({ leg, hip, torso, head: 270, arm: { hand: handUp, side: 1, front: true } });
  return [
    frame(down, { weights: [{ kind: 'dumbbell', at: handDown }] }),
    frame(up, { weights: [{ kind: 'dumbbell', at: handUp }], cues: [{ from: [52, 76], via: [55, 64], to: [52, 52] }] }),
    frame(down, { weights: [{ kind: 'dumbbell', at: handDown }] }),
  ];
}

/** Barbell deadlift: the bar over her mid-foot, arms straight, the bar close to the legs all the way up. */
function deadliftFrames(): Frame[] {
  const ax = 44;
  const barX = ax + 4;
  // 1, the set-up: the plate on the floor, shoulders just in front of the bar, back flat
  const bar1: P = [barX, FLOOR - 13];
  const sh1: P = [barX + 8, bar1[1] - 33];
  const t1 = 66;
  const hip1 = at(sh1, LEN.torso, t1 + 180);
  const set = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip1, torso: t1, head: t1 - 16, arm: { hand: bar1, side: 1, front: true } });
  // 2, the bar passing the knees: shins upright, hips rising with the shoulders
  const bar2: P = [barX + 1, 76];
  const t2 = 44;
  const sh2: P = [bar2[0] + 6, bar2[1] - 33.4];
  const hip2 = at(sh2, LEN.torso, t2 + 180);
  const mid = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip2, torso: t2, head: t2 - 14, arm: { hand: bar2, side: 1, front: true } });
  // 3, tall at the top: the bar against her thighs
  const hip3 = standHip(ax);
  const top = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip3, torso: -2, arm: { upper: 172, fore: 178, front: true } });
  const bar3 = pt(...handAt(shoulderOf(hip3, -2), 172, 178));
  return [
    frame(set, { weights: [{ kind: 'plate', at: bar1 }] }),
    frame(mid, { weights: [{ kind: 'plate', at: bar2 }], cues: [{ from: [70, 84], via: [74, 66], to: [70, 48] }] }),
    frame(top, { weights: [{ kind: 'plate', at: bar3 }] }),
  ];
}

/**
 * The dumbbell or kettlebell deadlift (Home "Deadlift", and the Barbell lifter's dumbbell stand-in).
 * `bell`: one kettlebell between her feet, held by the handle; otherwise a dumbbell in each hand at her sides.
 */
function lightDeadliftFrames(bell: boolean): Frame[] {
  const ax = 46;
  // the hand's height at the start: the bell's handle on the floor, or dumbbells at mid-shin
  const grip1: P = bell ? [ax + 4, FLOOR - 20 - 7] : [ax + 5, 90];
  const t1 = bell ? 62 : 60;
  const sh1: P = [grip1[0] + 7, grip1[1] - 33.2];
  const hip1 = at(sh1, LEN.torso, t1 + 180);
  const set = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip1, torso: t1, head: t1 - 16, arm: { hand: grip1, side: 1, front: true } });
  const grip2: P = [ax + 5, bell ? 66 : 70];
  const t2 = 38;
  const sh2: P = [grip2[0] + 5, grip2[1] - 33.5];
  const hip2 = at(sh2, LEN.torso, t2 + 180);
  const mid = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip2, torso: t2, head: t2 - 12, arm: { hand: grip2, side: 1, front: true } });
  const hip3 = standHip(ax);
  const top = fig({ leg: { ankle: [ax, FLOOR], side: 1 }, hip: hip3, torso: -2, arm: { upper: 174, fore: 178, front: true } });
  const grip3 = pt(...handAt(shoulderOf(hip3, -2), 174, 178));
  const w = (g: P): Weight => ({ kind: bell ? 'kettlebell' : 'dumbbell', at: g });
  return [
    frame(set, { weights: [w(grip1)] }),
    frame(mid, { weights: [w(grip2)], cues: [{ from: [72, 84], via: [76, 68], to: [72, 52] }] }),
    frame(top, { weights: [w(grip3)] }),
  ];
}

/** One-arm dumbbell row: the far hand on a bench, back flat, the near arm pulls the dumbbell to her hip. */
function rowFrames(): Frame[] {
  const hip: P = [36, 60];
  const torso = 76;
  const shoulder = shoulderOf(hip, torso);
  const support = pt(...at(shoulder, LEN.upper + LEN.fore - 0.5, 150));
  const props = [bench(Math.round(support[0]) - 8, 112, Math.round(support[1]) + 1)];
  const legs = { leg: { ankle: [42, FLOOR] as P, side: 1 as const } };
  const arm2 = { hand: support, side: 1 as const };
  const hang = pt(...at(shoulder, LEN.upper + LEN.fore - 0.5, 182));
  const down = fig({ ...legs, hip, torso, head: torso - 6, arm2, arm: { hand: hang, side: 1, front: true } });
  const pulled = fig({ ...legs, hip, torso, head: torso - 6, arm2, arm: { upper: 258, fore: 180, front: true } });
  const pulledHand = pt(...handAt(shoulder, 258, 180));
  return [
    frame(down, { props, weights: [{ kind: 'dumbbell', at: hang }] }),
    frame(pulled, { props, weights: [{ kind: 'dumbbell', at: pulledHand }], cues: [{ from: [76, 94], via: [70, 74], to: [60, 64] }] }),
    frame(down, { props, weights: [{ kind: 'dumbbell', at: hang }] }),
  ];
}

/** Split squat: one foot forward, one back on its toes; the back knee drops toward the floor. */
function splitSquatFrames(): Frame[] {
  const front: P = [74, FLOOR];
  const arm = { upper: 168, fore: 160, front: true };
  const upHip: P = [54, 62];
  const up = fig({ leg: { ankle: front, side: 1 }, leg2: { ankle: [24, 101], side: 1, foot: 'toes' }, hip: upHip, torso: 0, arm });
  const lowHip: P = [50, 80];
  const low = fig({ leg: { ankle: front, side: 1 }, leg2: { ankle: [20, 100], side: 1, foot: 'toes' }, hip: lowHip, torso: 0, arm });
  return [
    frame(up),
    frame(low, { cues: [{ from: [30, 70], via: [24, 80], to: [28, 92] }] }),
    frame(up),
  ];
}

/** Glute bridge: on her back, knees bent, arms left out (on the floor they'd draw over the body); she lifts her hips until knees, hips and shoulders line up. */
function bridgeFrames(): Frame[] {
  const y = FLOOR - HEAD_R;
  const shoulder: P = [30, y];
  const flatHip: P = [shoulder[0] + LEN.torso, y];
  const flat = fig({ leg: { ankle: [84, FLOOR], side: 1 }, hip: flatHip, torso: 270, head: 270 });
  const d = 72; // shoulder → hip → knee in one straight line at this angle
  const upHip = at(shoulder, LEN.torso, d);
  const knee = at(shoulder, LEN.torso + LEN.thigh, d);
  const ankle: P = [knee[0] - Math.sqrt(LEN.shin ** 2 - (FLOOR - knee[1]) ** 2), FLOOR];
  const up = fig({ leg: { ankle, side: 1 }, hip: upHip, torso: d + 180, head: 270 });
  // the torso is drawn hip → shoulder, so it points back down to the floor
  return [
    frame(flat),
    frame(up, { cues: [{ from: [56, 100], via: [52, 88], to: [58, 76] }] }),
    frame(flat),
  ];
}

// ---------- the front-on overhead press (look 7: "The overhead press, front-on", exact numbers) ----------

function pressFrame(left: { elbow?: P; hand: P }, cues: Cue[]): Frame {
  const mirror = (p: P): P => [r1(120 - p[0]), p[1]];
  const s: P = [47, 42];
  const segs: Seg[] = [
    { a: [47, 42], b: [73, 42], part: 'front' },
    { a: [60, 42], b: [60, 66.4], part: 'front' },
    { a: [54, 66.4], b: [66, 66.4], part: 'front' },
    { a: [54, 66.4], b: [52, 108], part: 'front' },
    { a: [66, 66.4], b: [68, 108], part: 'front' },
  ];
  for (const flip of [false, true]) {
    const m = flip ? mirror : (p: P) => p;
    if (left.elbow) segs.push({ a: m(s), b: m(left.elbow), part: 'front' }, { a: m(left.elbow), b: m(left.hand), part: 'front' });
    else segs.push({ a: m(s), b: m(left.hand), part: 'front' });
  }
  return {
    view: 'front', segs, head: [60, 35], headR: 5.6, props: [],
    weights: [{ kind: 'dumbbell', at: left.hand, scale: 0.8 }, { kind: 'dumbbell', at: mirror(left.hand), scale: 0.8 }],
    cues,
  };
}
function overheadPressFrames(): Frame[] {
  return [
    pressFrame({ elbow: [38, 53.6], hand: [38, 40.8] }, []),
    pressFrame({ elbow: [33, 45], hand: [33, 32.2] }, [{ from: [33, 24], via: [33, 18], to: [33, 12] }, { from: [87, 24], via: [87, 18], to: [87, 12] }]),
    pressFrame({ hand: [50, 15] }, []),
  ];
}

// ---------- the warm-ups (4.1): one frame, or two for a there-and-back ----------

function marchFrames(): Frame[] {
  const x = 56;
  const hip = standHip(x);
  // standing on the far leg, the near knee up to hip height, arms swinging opposite
  const knee = at(hip, LEN.thigh, 100);
  const ankle = at(knee, LEN.shin, 182);
  const f = fig({
    leg: { ankle, side: 1, foot: 'none' }, leg2: { ankle: [x, FLOOR], side: 1 }, hip, torso: 0,
    arm2: { upper: 150, fore: 100 }, arm: { upper: 205, fore: 175, front: true },
  });
  f.segs.push({ a: pt(...ankle), b: pt(ankle[0] + 10, ankle[1] + 2), part: 'foot' });
  return [frame(f)];
}

function chairSquatFrames(): Frame[] {
  const x = 56;
  const props = [box(16, 40, 86)];
  const stand = fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip: standHip(x), torso: 0, arm: { upper: 172, fore: 176 } });
  const hip: P = [40, 82];
  const low = fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip, torso: 34, head: 26, arm: { upper: 96, fore: 92 } });
  return [frame(stand, { props }), frame(low, { props })];
}

function hipHingeFrames(): Frame[] {
  const x = 54;
  const handsOnHips = (hip: P, torso: number): Arm => ({ hand: pt(...at(hip, 4, torso + 20)), side: 1, front: true });
  const hip1 = standHip(x);
  const stand = fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip: hip1, torso: 0, arm: handsOnHips(hip1, 0) });
  const hip2: P = [x - 9, 58];
  const t = 70;
  const hinge = fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip: hip2, torso: t, head: t - 10, arm: handsOnHips(hip2, t) });
  return [frame(stand), frame(hinge)];
}

function armCirclesFrames(): Frame[] {
  const x = 52;
  const hip = standHip(x);
  const shoulder = shoulderOf(hip, 0);
  const f = fig({ leg: { ankle: [x, FLOOR], side: 1 }, hip, torso: 0, arm2: { upper: 200, fore: 200 }, arm: { upper: 62, fore: 62, front: true } });
  // most of a circle around the shoulder, in the direction the arm sweeps (forward and down)
  const R = LEN.upper + LEN.fore + 4;
  const p = (deg: number) => pt(...at(shoulder, R, deg));
  return [frame(f, { cues: [{ from: p(20), via: p(80), to: p(140) }] })];
}

function lightSetsFrames(barbell = false): Frame[] {
  const g = barbell ? squatFrames(false) : gobletFrames(false);
  return [g[0], { ...g[1], cues: [] }];
}

export const FRAMES: Record<string, Frame[]> = {
  squat: squatFrames(false),
  box_squat: squatFrames(true),
  goblet_squat: gobletFrames(false),
  goblet_box_squat: gobletFrames(true),
  bench: benchFrames(),
  floor_press: floorPressFrames(),
  deadlift: deadliftFrames(),
  home_deadlift: lightDeadliftFrames(true),
  db_deadlift: lightDeadliftFrames(false),
  overhead_press: overheadPressFrames(),
  row: rowFrames(),
  split_squat: splitSquatFrames(),
  glute_bridge: bridgeFrames(),
  march: marchFrames(),
  chair_squat: chairSquatFrames(),
  hip_hinge: hipHingeFrames(),
  arm_circles: armCirclesFrames(),
  light_sets: lightSetsFrames(),
  light_sets_barbell: lightSetsFrames(true),
};
