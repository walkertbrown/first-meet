// The deadlift clips on production's frame grid (plan 2.3): pass 1 at 5 a second over the whole stretch, then
// pass 2 at 15 a second within 700 ms of each mark the judge finds on pass 1 and of each command. The phone's own
// caller runs live, on every frame, so its "Down!" comes from the full track. Runnable:  npx tsx tests/deadlift-lockout/prod-grid.ts
import { DeadliftCaller } from '../../web/lib/judge/commands';
import { judgeAttempt } from '../../web/lib/judge/attempt';
import { zoomWindows } from '../../web/lib/judge/zoom';
import { RULES } from '../../web/lib/judge/rules';
import type { Frame } from '../../web/lib/judge/pose';
import { ATTEMPTS, framesOf, loadPose, type Attempt } from './lockout';

export function prodGrid(a: Attempt) {
  const p = loadPose(a.clip);
  const full = framesOf(a, p);
  const caller = new DeadliftCaller(p, RULES);
  for (const f of full) if (caller.feed(f)?.cmd === 'down') break;
  const ct: Record<string, number> = { loaded: Math.round(a.loadedS * 1000) };
  if (caller.downAt !== null) ct.down = caller.downAt;
  // relative to "Bar is loaded.", as the attempt's clip starts there; 5 a second is every 200 ms of it
  const t0 = Math.round(a.loadedS * 1000);
  const onFive = (f: Frame) => (((f.t - t0) % 200) + 200) % 200 < 34;
  const pass1 = full.filter(onFive);
  const { windows } = zoomWindows(pass1, p, 'deadlift', ct);
  const frames = full.filter(f => onFive(f) || windows.some(([s, e]) => f.t >= s && f.t <= e));
  const v = judgeAttempt(frames, { ...p, duration: full[full.length - 1].t / 1000 } as never, 'deadlift', ct as never);
  const call = v.call.light === 'white' ? 'white' : `${v.call.light} ${(v.call as { reason?: string }).reason}`;
  return { v, call, p, grid: frames, windowAt: caller.windowAt, downAt: caller.downAt, frames: frames.length, full: full.length };
}

if (require.main === module) {
  for (const a of ATTEMPTS) {
    const { v, call: c, frames, full } = prodGrid(a);
    console.log(`${a.id.padEnd(16)} ${frames}/${full} frames  window ${v.measures.window_ms}  top ${v.judgedFrameMs}  -> ${c}`);
  }
}
