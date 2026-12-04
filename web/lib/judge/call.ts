// The call (plan 3.4): from the frames inside the attempt window, decide
// white, red (with a reason), or a close call (with a reason only referees see).
import { type Dims, type Frame, type Pt, type Side, type SidePts, measure, nearSide, SIDES } from './pose';
import { RULES, type Rules } from './rules';
import { StillTop } from './deadlift';

export type RedReason = 'depth' | 'no_lockout' | 'no_pause';
export type CloseReason = 'borderline_depth' | 'borderline_lockout' | 'visibility' | 'short_pause' | 'hitch';
export type Call =
  | { light: 'white' }
  | { light: 'red'; reason: RedReason }
  | { light: 'close'; reason: CloseReason };

export type RepResult = {
  call: Call;
  /** When the rep began: the knee going under 140° (squat), the bar starting up (deadlift). */
  startMs: number;
  /** The frame the call is about: the lowest frame (squat), her top (deadlift; for a red, her highest-hip frame). */
  judgedFrameMs: number;
  /** When the rep was over: standing back up (squat), still at the top (deadlift). Absent if it never was. */
  endMs?: number;
  depth?: number;
  bottomKneeDeg?: number;
  lockoutHipDeg?: number;
  lockoutKneeDeg?: number;
};

export type AttemptResult = {
  /** The attempt's one call: its first rep's, or the visibility close call. */
  call: Call;
  judgedFrameMs: number | null;
  reps: RepResult[];
  side: Side;
  /** The share of window frames where a near shoulder, hip, knee or ankle (not the ankle, for a deadlift) was under 0.5. */
  lowVisShare: number;
  /** True when no rep was seen at all (Try a lift: "We didn't see a squat."). */
  noRep: boolean;
};

export type Window = { start: number; end: number };

const inWindow = (frames: Frame[], w: Window) => frames.filter(f => f.t >= w.start && f.t <= w.end);

/** The points the window's visibility share counts (3.4, "Visibility"). A deadlift's red rests on the hip angle alone, so its
 *  share leaves out the ankle (CT-ITEM-122, The Playner, Dec 2); a squat's depth uses the ankle, so it keeps it. */
export const WINDOW_POINTS = {
  squat: ['shoulder', 'hip', 'knee', 'ankle'],
  deadlift: ['shoulder', 'hip', 'knee'],
} as const satisfies Record<string, readonly (keyof SidePts)[]>;

export function lowVisibilityShare(frames: Frame[], side: Side, rules: Rules = RULES,
  points: readonly (keyof SidePts)[] = WINDOW_POINTS.squat): number {
  if (!frames.length) return 1;
  const s = SIDES[side];
  const idx = points.map(k => s[k]);
  let low = 0;
  for (const f of frames) {
    if (!f.p || idx.some(i => f.p![i][2] < rules.visibilityMin)) low++;
  }
  return low / frames.length;
}

/**
 * The points each call is measured from (3.4, "Visibility on the judged frame").
 * The press points are the plan's guess; phase 2's press test checks them.
 */
export const JUDGED_POINTS = {
  squat: ['hip', 'knee', 'ankle'],
  /** a deadlift white: her top, where the knee angle is read too */
  deadlift: ['hip', 'knee', 'ankle'],
  /** a deadlift red `no_lockout`: her highest-hip frame, read from the hip angle alone (CT-ITEM-122) */
  deadliftRed: ['shoulder', 'hip', 'knee'],
  press: ['shoulder', 'elbow', 'wrist'],
} as const satisfies Record<string, readonly (keyof SidePts)[]>;

/**
 * True when every point the call is measured from is seen (visibility at least 0.5)
 * and sits inside the frame by the frame check's margin. When it's false the rep
 * is a close call `visibility`, never a white.
 */
export function judgedFrameSeen(p: Pt[], side: Side, points: readonly (keyof SidePts)[], rules: Rules = RULES): boolean {
  const s = SIDES[side], m = rules.frameCheck.edgeMargin;
  return points.every(k => {
    const [x, y, v] = p[s[k]];
    return v >= rules.visibilityMin && x >= m && x <= 1 - m && y >= m && y <= 1 - m;
  });
}

const VISIBILITY: Call = { light: 'close', reason: 'visibility' };

function depthCall(depth: number, stood: boolean, rules: Rules): Call {
  const r = rules.squat;
  if (depth < r.redDepthMax) return { light: 'red', reason: 'depth' };
  if (depth <= r.whiteDepthMin) return { light: 'close', reason: 'borderline_depth' };
  if (!stood) return { light: 'red', reason: 'no_lockout' };
  return { light: 'white' };
}

/**
 * Squat and goblet squat. Reps inside the window are split on the knee going
 * below 140° and back above 160°; each rep's call comes from depth at its lowest frame.
 */
export function judgeSquat(all: Frame[], d: Dims, w: Window, rules: Rules = RULES): AttemptResult {
  const frames = inWindow(all, w);
  const side = nearSide(frames);
  const lowVisShare = lowVisibilityShare(frames, side, rules);
  const r = rules.squat;
  const reps: RepResult[] = [];
  const squatRep = (b: NonNullable<typeof best>, stoodAt: number | null): RepResult => ({
    call: judgedFrameSeen(b.p, side, JUDGED_POINTS.squat, rules) ? depthCall(b.depth, stoodAt !== null, rules) : VISIBILITY,
    startMs, judgedFrameMs: b.t, ...(stoodAt !== null && { endMs: stoodAt }), depth: b.depth, bottomKneeDeg: b.knee,
  });
  let down = false;
  let best: { t: number; depth: number; knee: number; p: Pt[] } | null = null;
  let startMs = 0;
  for (const f of frames) {
    if (!f.p) continue;
    const m = measure(f.p, d, side);
    if (!down && m.knee_deg < r.downKneeMaxDeg) { down = true; startMs = f.t; best = { t: f.t, depth: m.depth, knee: m.knee_deg, p: f.p }; }
    if (down && best) {
      if (m.depth > best.depth) best = { t: f.t, depth: m.depth, knee: m.knee_deg, p: f.p };
      if (m.knee_deg > r.standKneeMinDeg) {
        reps.push(squatRep(best, f.t));
        down = false; best = null;
      }
    }
  }
  // went down but never stood back up before the window closed
  if (down && best) reps.push(squatRep(best, null));

  let call: Call;
  if (lowVisShare > rules.visibilityCloseCallShare) call = VISIBILITY;
  else if (!reps.length) call = { light: 'red', reason: 'no_lockout' };
  else call = reps[0].call;
  return { call, judgedFrameMs: reps[0]?.judgedFrameMs ?? null, reps, side, lowVisShare, noRep: !reps.length };
}

type DeadliftSeen = { t: number; hip: number; knee: number; p: Pt[] };

/**
 * Deadlift (plan 3.4, item 122). The window runs from its opening to "Down!" (`w.end`); her
 * top is looked for until "Down!" plus 0.5 s.
 *
 * Each rep runs from the window's opening (or the re-arm, hip back under 120°, on a Home
 * attempt) to the next re-arm. Her top is the frame in it where the lower of her hip and knee
 * angles is highest:
 * - white when hip and knee are both 160° or more on her top;
 * - red `no_lockout` only when the poses are seen and her highest hip stays under 140° (the
 *   knee reads low when the plate hides the shin, so the red rests on the hip alone);
 * - every other top is a close call `borderline_lockout`, and a top the phone can't see is a
 *   close call `visibility`. Never a straight red.
 * - a hitch, the hip going down more than 8° on the way up, is a close call `hitch`. It's
 *   looked for until her hip first passes 140°, or until "Down!" if it never does, so
 *   stillness at a 140–150° top is never read as a hitch (The Playner, Dec 2).
 * `downSoft`: "Down!" came with her hip or knee under 160° (the referees' line, 3.4).
 */
/** A clock Down!'s window without its no-pose frames after she's found lowering the bar (see judgeDeadlift). */
function framesForShare(frames: Frame[], d: Dims, side: Side, lowerBelowDeg: number): Frame[] {
  const found = frames.filter(f => f.p).map(f => ({ t: f.t, hip: measure(f.p!, d, side).hip_deg }));
  if (!found.length) return frames;
  const high = found.reduce((a, b) => (b.hip > a.hip ? b : a));
  const lowered = found.find(f => f.t > high.t && f.hip < lowerBelowDeg);
  return lowered ? frames.filter(f => f.p || f.t < lowered.t) : frames;
}

/** The median time between one frame and the next (0 with fewer than two frames). */
export function medianStepMs(frames: Frame[]): number {
  const steps = frames.slice(1).map((f, i) => f.t - frames[i].t).sort((a, b) => a - b);
  return steps.length ? steps[Math.floor(steps.length / 2)] : 0;
}

/** The longest stretch (ms) between the window opening and her being found lowering the bar after `topMs` (hip back under
 *  120°; or "Down!" if she never is) where her near shoulder, hip or knee can't be read: no pose, or one under 0.5. */
export function redGap(span: Frame[], d: Dims, side: Side, startMs: number, topMs: number, endMs: number, rules: Rules = RULES): number {
  const s = SIDES[side];
  const lowered = span.find(f => f.p && f.t > topMs && measure(f.p, d, side).hip_deg < rules.deadlift.rearmBelowDeg);
  const until = lowered ? lowered.t : endMs;
  let longest = 0, badFrom: number | null = null;
  for (const f of span) {
    if (f.t < startMs || f.t > until) continue;
    const ok = !!f.p && [s.shoulder, s.hip, s.knee].every(i => f.p![i][2] >= rules.visibilityMin);
    if (!ok && badFrom === null) badFrom = f.t;
    if (ok && badFrom !== null) { longest = Math.max(longest, f.t - badFrom); badFrom = null; }
  }
  if (badFrom !== null) longest = Math.max(longest, until - badFrom);
  return longest;
}

export function judgeDeadlift(all: Frame[], d: Dims, w: Window, rules: Rules = RULES): AttemptResult & { downSoft: boolean } {
  const r = rules.deadlift;
  const frames = inWindow(all, w);
  const side = nearSide(frames);
  const span = inWindow(all, { start: w.start, end: w.end + r.topAfterDownMs });
  const reps: RepResult[] = [];
  const top = new StillTop(rules);
  let downSoft = false;
  let seg: DeadliftSeen[] = [], segStart = span[0]?.t ?? w.start;
  let stillAt: { t: number; soft: boolean } | null = null;
  let stillSeen = false;
  let peakHip = -Infinity, lowHip = Infinity, hitch = false, passed = false;
  const close = (endMs: number | undefined) => {
    if (!seg.length) return;
    const best = seg.reduce((a, b) => (Math.min(b.hip, b.knee) > Math.min(a.hip, a.knee) ? b : a));
    const high = seg.reduce((a, b) => (b.hip > a.hip ? b : a));
    let call: Call, judged = best;
    if (high.hip < r.redBelowHipDeg) {
      judged = high;
      call = judgedFrameSeen(high.p, side, JUDGED_POINTS.deadliftRed, rules) ? { light: 'red', reason: 'no_lockout' } : VISIBILITY;
    } else if (!judgedFrameSeen(best.p, side, JUDGED_POINTS.deadlift, rules)) call = VISIBILITY;
    else if (hitch) call = { light: 'close', reason: 'hitch' };
    else if (best.hip >= r.straightDeg && best.knee >= r.straightDeg) call = { light: 'white' };
    else call = { light: 'close', reason: 'borderline_lockout' };
    reps.push({ call, startMs: segStart, judgedFrameMs: judged.t, endMs, lockoutHipDeg: judged.hip, lockoutKneeDeg: judged.knee });
  };
  for (const f of span) {
    if (!f.p) continue;
    const m = measure(f.p, d, side);
    if (stillAt && m.hip_deg < r.rearmBelowDeg) {
      // she has bent back down: the rep is over, and the next one starts here
      close(stillAt.t);
      seg = []; segStart = f.t; stillAt = null; top.reset();
      peakHip = -Infinity; lowHip = Infinity; hitch = false; passed = false;
    }
    seg.push({ t: f.t, hip: m.hip_deg, knee: m.knee_deg, p: f.p });
    // On the way up the hip angle should only open; a drop of more than 8° before it first
    // passes 140° (or before "Down!") is a hitch. While the hip keeps reaching new lows she is still going down
    // (into her set-up, or lowering), so the count starts again from there.
    if (!passed && f.t <= w.end) {
      if (m.hip_deg < lowHip) { lowHip = m.hip_deg; peakHip = m.hip_deg; hitch = false; }
      else if (m.hip_deg > peakHip) peakHip = m.hip_deg;
      else if (peakHip - m.hip_deg > r.hitchDropDeg) hitch = true;
      if (m.hip_deg > r.hitchTopDeg) passed = true;
    }
    if (!stillAt && f.t <= w.end) {
      const s = top.push({ t: f.t, hip: m.hip_deg, knee: m.knee_deg });
      if (s) { stillAt = s; stillSeen = true; if (s.soft) downSoft = true; }
    }
  }
  // "Down!" itself (the end of the window, the 12 s clock's too): her last seen frame by then
  const atDown = [...frames].reverse().find(f => f.p);
  if (atDown) {
    const m = measure(atDown.p!, d, side);
    if (m.hip_deg < r.straightDeg || m.knee_deg < r.straightDeg) downSoft = true;
  }
  // The window's visibility share (3.4, CT-ITEM-122). When "Down!" came from the 12 s clock (no still top in the window),
  // frames where no one was found at all are left out once she's been found lowering the bar (a found frame after her
  // highest hip, with her hip back under 120°): walking off after a failed pull can't turn its red into a close call.
  // Before that they count, so a pull whose pose is lost on the way up stays a close call. A frame where she's found but
  // her shoulder, hip or knee reads under 0.5 always counts, so a top the phone can't read is close, never red
  // (The Playner, Dec 2, after VibeSearch and NerdCider).
  const lowVisShare = lowVisibilityShare(stillSeen ? frames : framesForShare(frames, d, side, r.rearmBelowDeg), side, rules, WINDOW_POINTS.deadlift);
  // the last stretch is a rep when she reached a still top in it, or when it's the only one
  if (stillAt || !reps.length) close(stillAt?.t);
  let call: Call;
  if (lowVisShare > rules.visibilityCloseCallShare) call = VISIBILITY;
  else if (!reps.length) call = VISIBILITY;
  else call = reps[0].call;
  // A red needs her seen the whole way up (3.4, CT-ITEM-122, The Playner, Dec 2): from the window opening until she's
  // found lowering the bar, her near shoulder, hip and knee read 0.5 or more, with no gap over 0.2 s (no pose, or any of
  // the three low). Otherwise the phone may have missed her top, and it's close, never red.
  // "Over 0.2 s" has half the clip's median frame interval of room, so it never flips on 29.97 against 30 fps or a few ms
  // of jitter: at 30 fps, 6 missing frames are let through and 7 are a gap (The Playner, Dec 2, after NerdCider).
  if (call.light === 'red' && call.reason === 'no_lockout'
    && redGap(span, d, side, w.start, reps[0].judgedFrameMs, w.end, rules) > r.redSeenGapMaxMs + medianStepMs(span) / 2) call = VISIBILITY;
  return { call, judgedFrameMs: reps[0]?.judgedFrameMs ?? null, reps, side, lowVisShare, noRep: !reps.length, downSoft };
}
