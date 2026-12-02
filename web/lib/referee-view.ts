// What the referee's screens show (plan 5.33): the lift's name and the page title, the queue's
// wait, "What the judge measured", and the judge's marks for every frame of the clip, worked out
// on the server from the Workflow's pose points so the page never downloads the points.
import type { Db } from '@/db';
import type { BarPoint, Dims, Frame, Side } from '@/lib/judge';
import { callPath, measure, pressLateWhy } from '@/lib/judge';
import { closeCall, COMMAND_PROBLEM, WHY } from '@/lib/referee';

/** 3.7: lift names by division. */
const LIFT_NAMES: Record<string, { barbell: string; home: string }> = {
  squat: { barbell: 'Squat', home: 'Goblet squat' },
  bench: { barbell: 'Bench press', home: 'Overhead press' },
  deadlift: { barbell: 'Deadlift', home: 'Deadlift (dumbbells or bell)' },
};

export const liftName = (lift: string, division: string) =>
  LIFT_NAMES[lift]?.[division === 'home' ? 'home' : 'barbell'] ?? lift;

export const divisionName = (division: string) => (division === 'home' ? 'Home' : 'Barbell');

/** "100 lb", or a Home attempt's reps at a weight: "25 lb × 10". */
export function weightText(weight: number, units: string, repsDeclared: number | null) {
  const w = `${Number.isInteger(weight) ? weight : weight.toFixed(1)} ${units}`;
  return repsDeclared ? `${w} × ${repsDeclared}` : w;
}

/** One close call's page title: "<Lift> <n> · <weight> · <division>". */
export function closeCallTitle(a: { lift: string; number: number; weight: number; repsDeclared: number | null }, division: string, units: string) {
  return `${liftName(a.lift, division)} ${a.number} · ${weightText(a.weight, units, a.repsDeclared)} · ${divisionName(division)}`;
}

export const whyText = (reason: string | null) => (reason && WHY[reason]) || WHY.judge_unavailable;

/** Minutes waited, never "0 min". */
export const minutes = (s: number) => Math.max(1, Math.round(s / 60));

/** The queue's Body line: "<n> waiting · oldest <m> min". */
export function queueLine(rows: { waitingS: number }[]) {
  if (!rows.length) return null;
  return `${rows.length} waiting · oldest ${minutes(Math.max(...rows.map(r => r.waitingS)))} min`;
}

/** 3.4's deadlift line (item 122): "Down!" came with her hip or knee under 160°. The bot is sent it too. */
export const DEADLIFT_LINES = {
  softDown: "The phone called Down! before her hips and knees read straight. If she was still pulling up when Down! came, that's the phone's mistake: don't give a red for the lockout.",
};

/** 5.33's bench lines (3.4b). The pause is the bar's, and Press! is the phone's: its mistakes are never her red. */
export const BENCH_LINES = {
  every: "If she pressed on the phone's Press! before the bar had stopped, that's the phone's mistake: don't give a red for the pause.",
  sinking: "The phone called Press! while the bar was still going down. That's the phone's mistake: don't give a red for the pause.",
  lateStill: 'The phone called Press! late, after 1.5 s still.',
  // 3.4d step 11.3 (The Playner, Dec 2): a late Press! or none never excuses a bar that didn't stop
  lateLost: "The phone lost the bar and called Press! late. A late Press! doesn't excuse a bar that didn't stop: judge the pause by eye, from the clip. If the bar stays still on her chest for 0.5 s or more, that's a good pause. If it touches and goes straight back up (still for less than 0.3 s), that's red for the pause. In between, give her the benefit of the doubt.",
  noPress: "The phone never called Press! Judge the pause by eye, from the clip. If the bar stays still on her chest for 0.5 s or more, that's a good pause. If it touches and goes straight back up (still for less than 0.3 s), that's red for the pause. In between, give her the benefit of the doubt.",
  pauseLost: 'Pause: not measured. The phone lost the bar.',
  noPath: "We didn't get the phone's bar path, so the pause wasn't measured. Judge the pause by eye, from the clip.",
  pauseNoPath: 'Pause: not measured. No bar path from the phone.',
  lostNear: "The phone lost the bar around the pause, so its Press! may have come early. If she pressed on or after the call, don't give a red for the pause.",
  rackLost: "The phone lost the bar during the press and called Rack! 3 s later. Judge the lockout by eye, from the clip. If she was still pressing up when Rack! came, that's the phone's mistake: don't give a red for the lockout.",
} as const;

/**
 * "What the judge measured" (Small lines). On a `command_times` close call the judge didn't
 * run, so there's only the commands line. A Barbell bench (`bench` set) has the bar's pause and
 * 5.33's lines about the phone's Press!.
 */
export function measuredLines(reason: string | null, m: Record<string, unknown> | null,
  bench?: { commandTimes: Record<string, unknown> | null } | null): string[] {
  const n = (k: string) => (typeof m?.[k] === 'number' && Number.isFinite(m[k]) ? (m[k] as number) : null);
  if (reason === 'command_times') {
    const problem = COMMAND_PROBLEM[String(m?.command_times ?? '')] ?? COMMAND_PROBLEM.missing_soft;
    return [`Commands: ${problem}. Judge this one by eye, from the clip.`];
  }
  const out: string[] = [];
  if (bench) {
    const why = pressLateWhy(bench.commandTimes as never);
    const pause = n('pause_s');
    // a lost bar (5.33, item 107), or a lost or stuck frame near the bottom (item 108): no pause and no sinking
    // line, even from measures stored before these rules
    // item 110: no usable path came from the phone, so nothing was measured; the other lines as their own rules say
    const none = noPhonePath(m);
    const lost = none || why === 'lost' || m?.pause_lost === true;
    if (none) out.push(BENCH_LINES.pauseNoPath, BENCH_LINES.noPath);
    else if (lost) out.push(BENCH_LINES.pauseLost);
    else if (pause !== null) out.push(`Pause: the bar was still ${pause.toFixed(1)} s before Press!`);
    // 5.33 (Dec 2): only where the phone called Press! on time; never with no Press! or a late one (press_late)
    if (typeof bench.commandTimes?.press === 'number') out.push(BENCH_LINES.every);
    if (!lost && m?.press_while_sinking === true) out.push(BENCH_LINES.sinking);
    if (why === 'still') out.push(BENCH_LINES.lateStill);
    if (why === 'lost') out.push(BENCH_LINES.lateLost);
    // 3.4d step 11.3: no Press! at all, with the track not lost
    else if (!lost && typeof bench.commandTimes?.press !== 'number' && typeof bench.commandTimes?.press_late !== 'number') out.push(BENCH_LINES.noPress);
    // item 108: the server's path lost or stuck near the pause, with Press! not late from a loss
    else if (!none && m?.pause_lost === true) out.push(BENCH_LINES.lostNear);
    // item 116: Rack! 3 s after a loss, so the phone didn't judge the lockout; only on rack_why lost, never up or no_rep
    if (bench.commandTimes?.rack_why === 'lost') out.push(BENCH_LINES.rackLost);
    return out;
  }
  const depth = n('depth');
  if (depth !== null) out.push(`Depth: hip ${Math.abs(depth).toFixed(2)} thigh-lengths ${depth > 0 ? 'below' : 'above'} the knee`);
  const hip = n('lockout_hip_deg'), knee = n('lockout_knee_deg');
  if (hip !== null && knee !== null) out.push(`Lockout: hips ${Math.round(hip)}°, knees ${Math.round(knee)}°`);
  if (m?.down_soft === true) out.push(DEADLIFT_LINES.softDown);
  const pause = n('pause_s');
  if (pause !== null) out.push(`Pause: ${pause.toFixed(1)} s`);
  return out;
}

/** The marks on one frame, in the video's own pixels: shoulder, hip and knee on the judged side. */
export type MarkFrame = { t: number; s: [number, number]; h: [number, number]; k: [number, number] };
export type Track = { w: number; h: number; frames: MarkFrame[] };

const r1 = (v: number) => Math.round(v * 10) / 10;

/** The judge's marks for every frame with a pose, from the stored pose points (poses/<attempt>.json). */
export function trackOf(poses: (Dims & { frames: Frame[] }) | null, side: Side | null): Track | null {
  if (!poses || !Array.isArray(poses.frames) || !(poses.w > 0) || !(poses.h > 0)) return null;
  const d = { w: poses.w, h: poses.h };
  const sideOf = side === 'right' ? 'right' : 'left';
  const frames: MarkFrame[] = [];
  for (const f of poses.frames) {
    if (!f.p) continue;
    const m = measure(f.p, d, sideOf);
    frames.push({ t: Math.round(f.t), s: [r1(m.sh.x), r1(m.sh.y)], h: [r1(m.hip.x), r1(m.hip.y)], k: [r1(m.knee.x), r1(m.knee.y)] });
  }
  frames.sort((a, b) => a.t - b.t);
  return frames.length ? { w: d.w, h: d.h, frames } : null;
}

/** Look 5.13's bench marks: the plate's path, broken where the bar wasn't seen, and a tick for each command. */
export type BarTick = { cmd: 'start' | 'press' | 'rack'; label: 'START!' | 'PRESS!' | 'RACK!'; x: number; y: number; wide: boolean };
/** A command on the clip's scrub bar (look 5.14c, no phone path): its label and its time in the clip, ms. */
export type ScrubTick = { cmd: BarTick['cmd']; label: BarTick['label']; ms: number };
/**
 * `scrub` is set when no usable path came from the phone (3.4b, item 110): nothing is drawn on the picture, and the
 * three commands sit on the scrub bar instead.
 */
export type BarTrack = { w: number; h: number; segs: [number, number][][]; ticks: BarTick[]; scrub?: ScrubTick[] };
/** bar/<attempt>.json: `source` "phone" (item 110) or "server" (no usable phone path); none on an older row. */
type BarFile = { w: number; h: number; path: BarPoint[]; source?: 'phone' | 'server' };

/** The commands at their times in the clip, for the scrub bar: a `press_late` "Press!" at the time it was called. */
export function scrubTicks(ct: Record<string, unknown> | null): ScrubTick[] {
  const time = (k: string) => (typeof ct?.[k] === 'number' && Number.isFinite(ct[k]) && (ct[k] as number) >= 0 ? (ct[k] as number) : null);
  const out: ScrubTick[] = [];
  const add = (cmd: ScrubTick['cmd'], label: ScrubTick['label'], ms: number | null) => { if (ms !== null) out.push({ cmd, label, ms }); };
  add('start', 'START!', time('start'));
  add('press', 'PRESS!', time('press') ?? time('press_late'));
  add('rack', 'RACK!', time('rack'));
  return out.sort((a, b) => a.ms - b.ms);
}

/** No usable phone path (3.4b, item 110): the measures say so, or the saved file is the server's track. */
export const noPhonePath = (m: Record<string, unknown> | null, bar?: { source?: string } | null) =>
  m?.bar_path === 'none' || bar?.source === 'server';

/**
 * The bench marks from the stored plate path (bar/<attempt>.json) and the phone's command times, in the
 * clip's pixels. A tick sits on the last point the plate was seen at or before its command (a late
 * Press! in a lost stretch included), or else the first one after. "Press! while sinking" makes the
 * Press! tick wide.
 */
export function barTrackOf(bar: BarFile | null, ct: Record<string, unknown> | null, m: Record<string, unknown> | null): BarTrack | null {
  if (!bar || !(bar.w > 0) || !(bar.h > 0) || !Array.isArray(bar.path) || !ct) return null;
  const { w, h } = bar;
  // the server's track is never drawn: a line that slid off the plate is worse than none (look 5.14c)
  if (noPhonePath(m, bar)) { const scrub = scrubTicks(ct); return scrub.length ? { w, h, segs: [], ticks: [], scrub } : null; }
  const path = bar.path.filter(p => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
  const { seen } = callPath(path, ct as never, { w, h });
  const px = (p: BarPoint): [number, number] => [r1(p[1] * w), r1(p[2] * h)];
  const segs: [number, number][][] = [];
  let cur: [number, number][] = [];
  path.forEach((p, i) => {
    if (seen[i]) cur.push(px(p));
    else if (cur.length) { segs.push(cur); cur = []; }
  });
  if (cur.length) segs.push(cur);
  const ok = path.filter((_, i) => seen[i]);
  if (!ok.length) return null;
  const at = (t: number) => [...ok].reverse().find(p => p[0] <= t) ?? ok[0];
  const time = (k: string) => (typeof ct[k] === 'number' && Number.isFinite(ct[k]) ? (ct[k] as number) : null);
  const ticks: BarTick[] = [];
  const add = (cmd: BarTick['cmd'], label: BarTick['label'], t: number | null, wide = false) => {
    if (t === null) return;
    const [x, y] = px(at(t));
    ticks.push({ cmd, label, x, y, wide });
  };
  add('start', 'START!', time('start'));
  add('press', 'PRESS!', time('press') ?? time('press_late'), m?.press_while_sinking === true && m?.pause_lost !== true);
  add('rack', 'RACK!', time('rack'));
  return { w, h, segs: segs.filter(sg => sg.length > 1), ticks };
}

/** What the page needs from R2: a signed link to the clip and the stored pose points. */
export interface ClipStore {
  signedGet(key: string, seconds?: number): Promise<string>;
  getJson<T>(key: string): Promise<T | null>;
}

/** One close call, ready for the page: never the lifter's name (5.33). */
export async function closeCallView(db: Db, store: ClipStore | null, attemptId: string) {
  const c = await closeCall(db, attemptId);
  if (!c) return null;
  const a = c.a;
  const m = (a.measures ?? null) as Record<string, unknown> | null;
  // why the judge sent it: once lights land (the referee bot's, 5.33), the attempt's reason is the red's
  const sent = a.status === 'close_call' ? a.reason : typeof m?.close_reason === 'string' ? m.close_reason : a.reason;
  // 3.4b: a Barbell bench is judged on the plate's path, not the pose
  const bench = a.lift === 'bench' && c.division !== 'home';
  let videoUrl: string | null = null, track: Track | null = null, bar: BarTrack | null = null;
  if (store && a.videoKey) {
    try { videoUrl = await store.signedGet(a.videoKey); } catch { videoUrl = null; }
  }
  if (store && bench && a.barKey && sent !== 'command_times') {
    try { bar = barTrackOf(await store.getJson<BarFile>(a.barKey), a.commandTimes as Record<string, unknown> | null, m); } catch { bar = null; }
  }
  if (store && !bench && a.posesKey && sent !== 'command_times') {
    try { track = trackOf(await store.getJson<Dims & { frames: Frame[] }>(a.posesKey), (m?.side as Side) ?? null); } catch { track = null; }
  }
  return {
    attempt: a, meetKind: c.meetKind, lifterId: c.lifterId, secondOpinion: c.secondOpinion,
    title: closeCallTitle(a, c.division, c.units),
    ageGroup: c.ageGroup,
    division: c.division,
    why: whyText(sent),
    measured: measuredLines(sent, m, bench ? { commandTimes: a.commandTimes as Record<string, unknown> | null } : null),
    videoUrl, track, bar,
  };
}
