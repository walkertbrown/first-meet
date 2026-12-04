// The deadlift's "still at the top" test (plan 3.4, item 122), shared by the live caller
// (commands.ts) and the judge (call.ts), so the two always agree on when "Down!" came.
import { RULES, type Rules } from './rules';

export type Angles = { t: number; hip: number; knee: number };

/**
 * "Down!" as soon as she's still at the top: her hip is past 140°, and over the last
 * 0.2 s (at least 3 frames) it has moved within 10° and opened no more than 2°, when her
 * hip and knee are both 160° or more on this frame. When they aren't, she must be still
 * for 0.8 s instead: a soft top, or a grind that stalls partway up, gets longer to finish.
 *
 * "Over the last 0.2 s" counts as covered when the oldest frame kept is within one frame's
 * slack (`stillSlackMs`) of 0.2 s back, so a 15 fps track and a 30 fps phone read alike.
 */
export class StillTop {
  private hist: Angles[] = [];
  constructor(private rules: Rules = RULES) {}

  reset() { this.hist = []; }

  /** Feed one seen frame. Returns null, or the frame "Down!" comes on and whether it came soft. */
  push(a: Angles): { t: number; soft: boolean; waitMs: number } | null {
    const r = this.rules.deadlift;
    this.hist.push(a);
    this.hist = this.hist.filter(h => a.t - h.t <= r.stillLongMs + 1);
    if (a.hip <= r.topDeg) return null;
    const straight = a.hip >= r.straightDeg && a.knee >= r.straightDeg;
    const waitMs = straight ? r.stillShortMs : r.stillLongMs;
    const recent = this.hist.filter(h => a.t - h.t <= waitMs + 1);
    if (recent.length < r.stillMinFrames) return null;
    if (a.t - recent[0].t < waitMs - r.stillSlackMs) return null;
    const hips = recent.map(h => h.hip);
    if (Math.max(...hips) - Math.min(...hips) > r.stillRangeDeg) return null;
    if (a.hip - recent[0].hip > r.stillGainDeg) return null;
    return { t: a.t, soft: !straight, waitMs };
  }
}
