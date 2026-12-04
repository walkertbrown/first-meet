// The deadlift lockout on every licensed deadlift clip (plan 3.4, item 122): the product's own caller
// and judge, run on the worker's poses. Used by tests/unit/deadlift-lockout.test.ts, and runnable on its
// own to print the table:  npx tsx tests/deadlift-lockout/lockout.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { DeadliftCaller } from '../../web/lib/judge/commands';
import { judgeAttempt } from '../../web/lib/judge/attempt';
import { measure, nearSide, SIDES, type Frame } from '../../web/lib/judge/pose';
import { RULES } from '../../web/lib/judge/rules';

export type Pose = { w: number; h: number; fps: number; frames: Frame[]; kept_s: [number, number][] };
export const POSES_DIR = join(__dirname, 'poses');
export const loadPose = (clip: string): Pose => JSON.parse(gunzipSync(readFileSync(join(POSES_DIR, `${clip}.json.gz`))).toString('utf8'));

/**
 * Each attempt: its clip, and the stretch the phone would run on, from "Bar is loaded." (`loadedS`) to
 * `untilS`. The call by eye is VibeSearch's (vibesearch/squat-deadlift-clips/README.md).
 */
export type Attempt = {
  id: string; clip: string; loadedS: number; untilS: number; eye: 'white' | 'red'; note?: string;
  /** frames with no one found (no pose at all) added after `untilS`, out to this time */
  padToS?: number;
  /** pad with her last frame instead, found but with both shoulders and hips under 0.5, as if she half-left the shot */
  padFound?: boolean;
  /** her shoulders and hips marked under 0.5 between these times (a top the phone can't read) */
  unseen?: { fromS: number; toS: number };
  /** no pose at all between these times (the worker lost her) */
  gone?: { fromS: number; toS: number };
  /** cut the clip from fromS to toS and close it up, so what came after comes toS − fromS sooner (`untilS` is in the
   *  clip's own time, before the cut) */
  splice?: { fromS: number; toS: number };
  /** pad with her last pose as it was: she stays there, in shot */
  padHold?: boolean;
};
export const ATTEMPTS: Attempt[] = [
  { id: 'demo rep 1', clip: 'deadlift-demo', loadedS: 0, untilS: 4.1, eye: 'white' },
  { id: 'demo rep 2', clip: 'deadlift-demo', loadedS: 4.1, untilS: 7.4, eye: 'white' },
  { id: 'dvids-deadlift', clip: 'dvids-548431', loadedS: 0.5, untilS: 34.3, eye: 'white', note: 'his set-up hip rise (4.3 s) must not open the window' },
  { id: 'raj-200', clip: 'kG2ZVHfO1Rw', loadedS: 0, untilS: 21.0, eye: 'white', note: 'the clip opens mid-pull: white at the second top' },
  { id: 'raj-220', clip: 'kG2ZVHfO1Rw', loadedS: 21.3, untilS: 27.8, eye: 'white' },
  { id: 'yz-deadlift', clip: 'YZynz4JM3YY', loadedS: 5.5, untilS: 53.5, eye: 'white', note: 'held back from the bot: its pose numbers only, no picture' },
  {
    id: 'warden-350-fail', clip: 'dreuqd5qrvs', loadedS: 0, untilS: 13.93, padToS: 16, eye: 'red',
    note: 'the clip is spliced at 14.0 s (its 14.00 s frame is the next scene, him standing), so the stretch is cut at 13.93 s '
      + 'and frames with no one seen are added out to 16 s, as the phone would see if he walked off (The Playner, Dec 2)',
  },
  { id: 'warden-350', clip: 'dreuqd5qrvs', loadedS: 15.5, untilS: 33.5, eye: 'white' },
  { id: 'warden-360', clip: 'dreuqd5qrvs', loadedS: 44.6, untilS: 60.5, eye: 'white' },
];

export type Outcome = {
  windowS: number | null; downS: number | null; downWhy: 'still' | 'clock' | null; soft: boolean;
  /** Seconds from her hip first passing 140° (after the window opened) to "Down!". */
  afterTopS: number | null;
  /** The attempt's call, and its first rep's before the window's visibility share is applied. */
  call: string; repCall: string | null; lowVisShare: number; topS: number | null; topHip: number | null; topKnee: number | null; highestHip: number | null;
};

export function framesOf(a: Attempt, p: Pose): Frame[] {
  const fr = p.frames.filter(f => f.t >= a.loadedS * 1000 && f.t <= a.untilS * 1000)
    .map(f => a.unseen && f.p && f.t >= a.unseen.fromS * 1000 && f.t <= a.unseen.toS * 1000 ? { ...f, p: dim(f.p) } : f)
    .map(f => (a.gone && f.t >= a.gone.fromS * 1000 && f.t <= a.gone.toS * 1000 ? { ...f, p: null } : f))
    .filter(f => !a.splice || f.t <= a.splice.fromS * 1000 || f.t > a.splice.toS * 1000)
    .map(f => (a.splice && f.t > a.splice.toS * 1000 ? { ...f, t: Math.round(f.t - (a.splice.toS - a.splice.fromS) * 1000) } : f));
  if (a.padToS) {
    const step = 1000 / p.fps;
    const last = fr[fr.length - 1];
    const fill = a.padHold ? last.p : a.padFound ? dim(last.p!) : null;
    for (let t = last.t + step; t <= a.padToS * 1000; t += step) fr.push({ t: Math.round(t), p: fill } as Frame);
  }
  return fr;
}

/** The same pose with both shoulders and both hips read under 0.5 (the points stay where they were). */
function dim(pts: NonNullable<Frame['p']>): NonNullable<Frame['p']> {
  const low = new Set([SIDES.left.shoulder, SIDES.left.hip, SIDES.right.shoulder, SIDES.right.hip]);
  return pts.map((q, i) => (low.has(i) ? [q[0], q[1], 0.1, ...q.slice(3)] : q)) as NonNullable<Frame['p']>;
}

export function runAttempt(a: Attempt, p: Pose = loadPose(a.clip)): Outcome {
  const frames = framesOf(a, p);
  const caller = new DeadliftCaller(p, RULES);
  let why: Outcome['downWhy'] = null;
  for (const f of frames) {
    const c = caller.feed(f);
    if (c?.cmd === 'down') { why = c.noLockout ? 'clock' : 'still'; break; }
  }
  const side = nearSide(frames);
  const ang = (f: Frame) => measure(f.p!, p, side);
  const passed = caller.windowAt === null ? undefined
    : frames.find(f => f.p && f.t >= caller.windowAt! && ang(f).hip_deg > RULES.deadlift.topDeg);
  const last = frames[frames.length - 1].t;
  const ct: Record<string, number> = { loaded: Math.round(a.loadedS * 1000) };
  if (caller.downAt !== null) ct.down = caller.downAt;
  const v = judgeAttempt(frames, { ...p, duration: last / 1000 } as never, 'deadlift', ct as never);
  const r = v.result;
  if (!r) throw new Error(`${a.id}: the judge didn’t run (${v.call.light})`);
  const rep = r.reps[0];
  const span = r.reps.length ? frames.filter(f => f.p && f.t >= caller.windowAt! && f.t <= (caller.downAt ?? last) + RULES.deadlift.topAfterDownMs) : [];
  const highestHip = span.length ? Math.max(...span.map(f => ang(f).hip_deg)) : null;
  return {
    windowS: caller.windowAt === null ? null : caller.windowAt / 1000,
    downS: caller.downAt === null ? null : caller.downAt / 1000,
    downWhy: why,
    soft: v.measures.down_soft === true,
    afterTopS: passed && caller.downAt !== null && why === 'still' ? (caller.downAt - passed.t) / 1000 : null,
    call: v.call.light === 'white' ? 'white' : `${v.call.light} ${(v.call as { reason?: string }).reason}`,
    repCall: rep ? (rep.call.light === 'white' ? 'white' : `${rep.call.light} ${(rep.call as { reason?: string }).reason}`) : null,
    lowVisShare: r.lowVisShare,
    topS: rep ? rep.judgedFrameMs / 1000 : null,
    topHip: rep?.lockoutHipDeg ?? null,
    topKnee: rep?.lockoutKneeDeg ?? null,
    highestHip,
  };
}

/**
 * The phone saw her whole lift (its "Down!" comes from the full track), but the worker's poses missed her set-up: no
 * pose from "Bar is loaded." until her hip first passes 100° on the way up (NerdCider's case, phase 6 at 5e3f9be).
 */
export function runWithoutSetUp(a: Attempt, p: Pose = loadPose(a.clip)) {
  const fr = framesOf(a, p);
  const side = nearSide(fr);
  const caller = new DeadliftCaller(p, RULES);
  for (const f of fr) if (caller.feed(f)?.cmd === 'down') break;
  const up = fr.find(f => f.p && f.t >= caller.windowAt! && measure(f.p, p, side).hip_deg > 100)!.t;
  const frames = fr.map(f => (f.t < up ? { ...f, p: null } : f));
  const ct: Record<string, number> = { loaded: Math.round(a.loadedS * 1000) };
  if (caller.downAt !== null) ct.down = caller.downAt;
  const v = judgeAttempt(frames, { ...p, duration: fr[fr.length - 1].t / 1000 } as never, 'deadlift', ct as never);
  return { v, missedUntil: up, call: v.call.light === 'white' ? 'white' : `${v.call.light} ${(v.call as { reason?: string }).reason}` };
}

if (require.main === module) {
  const f = (x: number | null, d = 2) => (x === null ? '-' : x.toFixed(d));
  for (const a of ATTEMPTS) {
    const o = runAttempt(a);
    console.log(`${a.id.padEnd(16)} eye ${a.eye.padEnd(5)} window ${f(o.windowS)}  Down! ${f(o.downS)} (${o.downWhy}${o.soft ? ', soft' : ''}, ${f(o.afterTopS)} s after hip 140)  `
      + `top ${f(o.topS)} hip ${f(o.topHip, 0)} knee ${f(o.topKnee, 0)}  highest hip ${f(o.highestHip, 0)}  rep ${o.repCall}, low-vis ${f(o.lowVisShare)}  -> ${o.call}`);
  }
}
