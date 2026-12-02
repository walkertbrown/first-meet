// The commands, called live from what the judge sees (plan 3.4).
// Each caller is fed frames in time order and returns a command when one is due.
import { type Dims, type Frame, type Measures, type Side, measure, nearSide } from './pose';
import { checkSpot } from './frame-check';
import { RULES, type Rules } from './rules';
import { StillTop } from './deadlift';

type Sample = { t: number; m: Measures };

/**
 * The hip's movement over the last `ms`, in torso lengths. Null until `ms` of frames are in hand.
 * The window opens on the last frame at or before `now - ms`, so a slow device (a frame every
 * 600 ms, say) still has two frames spanning it and can call the command.
 */
export function hipRange(hist: Sample[], now: number, ms: number): number | null {
  if (!hist.length || now - hist[0].t < ms) return null;
  let from = hist.length - 1;
  while (from > 0 && now - hist[from].t < ms) from--;
  const recent = hist.slice(from);
  if (recent.length < 2) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, torso = 0;
  for (const s of recent) {
    minX = Math.min(minX, s.m.hip.x); maxX = Math.max(maxX, s.m.hip.x);
    minY = Math.min(minY, s.m.hip.y); maxY = Math.max(maxY, s.m.hip.y);
    torso += s.m.torso;
  }
  torso /= recent.length;
  return Math.hypot(maxX - minX, maxY - minY) / torso;
}

export type SquatCommand = { cmd: 'squat' | 'rack'; t: number; noRep?: boolean } | { cmd: 'rep'; t: number; k: number };

/**
 * Squat: "Squat!" when she stands still and upright and the spot still passes;
 * "Rack!" after down (knee < 140°) and up (knee > 160°) and 0.5 s still;
 * "Rack!" anyway 20 s after "Squat!" with no rep.
 *
 * `reps` (a Home attempt, 3.8a): each rep is counted when she stands back up ("rep", k), and
 * "Rack!" comes after the declared reps and 0.5 s still. With no rep for 20 s it racks anyway.
 */
export class SquatCaller {
  state: 'waiting' | 'lifting' | 'done' = 'waiting';
  squatAt: number | null = null;
  rackAt: number | null = null;
  wentDown = false;
  repsDone = 0;
  private counted = false;
  private lastRepAt: number | null = null;
  private pending: SquatCommand | null = null;
  private hist: Sample[] = [];
  private side: Side | null = null;
  /** `skipFrameCheck`: "Squat!" doesn't wait for the spot (the tests' 3/4 clips; plan 3.4, piece 1). */
  constructor(private d: Dims, private rules: Rules = RULES, private skipFrameCheck = false, private reps = 1) {}

  feed(f: Frame): SquatCommand | null {
    if (this.pending) { const p = this.pending; this.pending = null; return p; }
    const r = this.rules.squat;
    if (this.state === 'done') return null;
    // one rep: 20 s from "Squat!"; many: 20 s from the last rep
    const since = this.reps > 1 ? (this.lastRepAt ?? this.squatAt) : this.squatAt;
    if (this.state === 'lifting' && since !== null && f.t - since >= r.noRepMs) {
      this.state = 'done'; this.rackAt = f.t;
      return { cmd: 'rack', t: f.t, noRep: this.repsDone === 0 && !this.wentDown };
    }
    if (!f.p) { this.hist = []; return null; }
    const side = this.side ?? nearSide(f);
    const m = measure(f.p, this.d, side);
    this.hist.push({ t: f.t, m });
    while (this.hist.length && f.t - this.hist[0].t > 2000) this.hist.shift();

    if (this.state === 'waiting') {
      const range = hipRange(this.hist, f.t, r.stillMs);
      if (m.knee_deg > r.standKneeMinDeg && range !== null && range < r.stillHipMaxTorso && (this.skipFrameCheck || checkSpot(f.p, this.d, this.rules).ok)) {
        this.state = 'lifting'; this.squatAt = f.t; this.side = side;
        return { cmd: 'squat', t: f.t };
      }
      return null;
    }
    // lifting
    if (m.knee_deg < r.downKneeMaxDeg) this.wentDown = true;
    let rep: SquatCommand | null = null;
    if (this.wentDown && m.knee_deg > r.standKneeMinDeg) {
      if (!this.counted) {
        this.counted = true; this.repsDone++; this.lastRepAt = f.t;
        rep = { cmd: 'rep', t: f.t, k: this.repsDone };
      }
      if (this.repsDone < this.reps) {
        // up from this rep: the next one starts
        this.wentDown = false; this.counted = false;
        return rep;
      }
      const range = hipRange(this.hist.filter(s => s.m.knee_deg > r.standKneeMinDeg), f.t, r.rackStillMs);
      if (range !== null && range < r.stillHipMaxTorso) {
        this.state = 'done'; this.rackAt = f.t;
        const rack: SquatCommand = { cmd: 'rack', t: f.t };
        if (rep) { this.pending = rack; return rep; }
        return rack;
      }
    }
    return rep;
  }
}

export type DeadliftCommand =
  | { cmd: 'start-window'; t: number }
  | { cmd: 'down'; t: number; noLockout?: boolean; soft?: boolean }
  | { cmd: 'rep'; t: number; k: number; soft?: boolean };

/**
 * Deadlift (plan 3.4, item 122). No start command.
 * - The window opens only after she's been seen bent (hip under 90°) after "Bar is loaded.",
 *   and then her hip rises 2% of her torso above its loaded place and passes 90°. Standing
 *   at the bar before she bends opens nothing.
 * - "Down!" as soon as she's still at the top (`StillTop`: hip past 140°, still for 0.2 s when
 *   hip and knee are both 160° or more, or 0.8 s when they aren't). `soft` says it came with
 *   her hip or knee under 160°, so the referees are told it may be the phone's mistake.
 * - "Down!" anyway 12 s after the window opens with no top: only a fallback.
 *
 * `reps` (a Home attempt, 3.8a): each still top is a rep ("rep", k, and the stage says "Down!");
 * the next starts once her hip bends back under 120° (Buildnanafest's choice; the plan doesn't
 * say). "Down!" ends it at the declared reps, or 8 s after a rep with no new one.
 */
export class DeadliftCaller {
  state: 'loaded' | 'lifting' | 'done' = 'loaded';
  windowAt: number | null = null;
  downAt: number | null = null;
  /** True when "Down!" came with her hip or knee under 160° (any rep, on a Home attempt). */
  downSoft = false;
  repsDone = 0;
  private base: { y: number; torso: number; n: number } = { y: 0, torso: 0, n: 0 };
  private bent = false;
  private top: StillTop;
  private lastRepAt: number | null = null;
  private armed = true;
  private side: Side | null = null;
  constructor(private d: Dims, private rules: Rules = RULES, private reps = 1) { this.top = new StillTop(rules); }

  feed(f: Frame): DeadliftCommand | null {
    const r = this.rules.deadlift;
    if (this.state === 'done') return null;
    if (this.state === 'lifting' && this.lastRepAt !== null && f.t - this.lastRepAt >= r.homeNoRepMs) {
      this.state = 'done'; this.downAt = f.t;
      return { cmd: 'down', t: f.t };
    }
    if (this.state === 'lifting' && this.lastRepAt === null && this.windowAt !== null && f.t - this.windowAt >= r.noLockoutMs) {
      this.state = 'done'; this.downAt = f.t;
      return { cmd: 'down', t: f.t, noLockout: true };
    }
    if (!f.p) return null;
    const side = this.side ?? nearSide(f);
    const m = measure(f.p, this.d, side);
    if (this.state === 'loaded') {
      if (m.hip_deg < r.windowBentBelowDeg) this.bent = true;
      if (this.bent && m.hip_deg > r.windowBentBelowDeg && this.base.n >= 3
        && this.base.y - m.hip.y > r.windowStartHipRiseTorso * (this.base.torso / this.base.n)) {
        this.state = 'lifting'; this.windowAt = f.t; this.side = side;
        return { cmd: 'start-window', t: f.t };
      }
      // the baseline is the hip's lowest place while loaded (largest y)
      if (this.base.n === 0 || m.hip.y > this.base.y) this.base.y = m.hip.y;
      this.base.torso += m.torso; this.base.n++;
      return null;
    }
    if (!this.armed) {
      if (m.hip_deg < r.rearmBelowDeg) { this.armed = true; this.top.reset(); }
      return null;
    }
    const still = this.top.push({ t: f.t, hip: m.hip_deg, knee: m.knee_deg });
    if (!still) return null;
    if (still.soft) this.downSoft = true;
    if (this.reps <= 1) { this.state = 'done'; this.downAt = f.t; return { cmd: 'down', t: f.t, soft: still.soft }; }
    this.repsDone++; this.lastRepAt = f.t; this.armed = false;
    if (this.repsDone >= this.reps) { this.state = 'done'; this.downAt = f.t; }
    return { cmd: 'rep', t: f.t, k: this.repsDone, soft: still.soft };
  }
}
