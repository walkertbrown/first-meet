// The deadlift lockout (plan 3.4, item 122): "Down!" once she's still at her top, and her top judged.
// On every licensed deadlift clip, with the worker's poses (tests/deadlift-lockout/), and on two
// made-up tracks for the stall and the still soft top.
import { describe, expect, it } from 'vitest';
import { ATTEMPTS, loadPose, runAttempt, runWithoutSetUp, type Outcome } from '../deadlift-lockout/lockout';
import { prodGrid } from '../deadlift-lockout/prod-grid';
import { body } from './body';
import { DeadliftCaller, judgeAttempt, RULES, type Frame } from '../../web/lib/judge';
import { DEADLIFT_LINES, measuredLines } from '../../web/lib/referee-view';

const by = new Map<string, Outcome>();
const out = (id: string) => {
  if (!by.has(id)) by.set(id, runAttempt(ATTEMPTS.find(a => a.id === id)!));
  return by.get(id)!;
};

describe('the licensed deadlift clips (item 122)', () => {
  // Down! (s), the frame of her top (s) and its hip and knee: the measured table (Dec 2, 5:55 AM)
  const table: [string, number, number, number, number][] = [
    ['demo rep 1', 2.53, 2.47, 175, 175],
    ['demo rep 2', 6.27, 6.20, 176, 176],
    ['dvids-deadlift', 20.00, 19.93, 168, 167],
    ['raj-200', 10.73, 10.67, 167, 167],
    ['raj-220', 25.80, 25.73, 169, 170],
    ['yz-deadlift', 17.87, 17.67, 178, 180],
    ['warden-350', 26.73, 27.00, 166, 157],
    ['warden-360', 56.40, 56.07, 169, 153],
  ];
  it.each(table)('%s: Down! at %s s, still at her top; her top at %s s reads hip %s, knee %s', (id, down, top, hip, knee) => {
    const o = out(id);
    expect(o.downWhy).toBe('still');
    expect(o.downS).toBeCloseTo(down, 2);
    expect(o.topS).toBeCloseTo(top, 2);
    expect(Math.round(o.topHip!)).toBe(hip);
    expect(Math.round(o.topKnee!)).toBe(knee);
  });

  it.each(['demo rep 1', 'demo rep 2', 'dvids-deadlift', 'raj-220', 'yz-deadlift'])('%s: white, as by eye, and Down! not soft', id => {
    expect(out(id).call).toBe('white');
    expect(out(id).soft).toBe(false);
  });

  it('DVIDS: his set-up hip rise (about 4.3 s) does not open the window; his pull (about 19 s) does', () => {
    expect(out('dvids-deadlift').windowS).toBeCloseTo(19.0, 1);
  });

  it('raj-200: the clip opens mid-pull, and Down! comes at his second top, which reads white', () => {
    const o = out('raj-200');
    expect(o.downS).toBeGreaterThan(10);
    expect(o.repCall).toBe('white');
  });

  it('raj-200: white. His near ankle is under 0.5 on 68% of the window, but a deadlift’s window share leaves out the ankle', () => {
    // CT-ITEM-122, The Playner, Dec 2 (B): the red rests on the hip angle alone; his top, where the knee is read, is seen
    const o = out('raj-200');
    expect(o.lowVisShare).toBe(0);
    expect(o.call).toBe('white');
  });

  it('the Wardens: Down! after 0.8 s still (his knee reads under 160), soft, and a close call, never red', () => {
    for (const id of ['warden-350', 'warden-360']) {
      const o = out(id);
      expect(o.soft).toBe(true);
      expect(o.afterTopS).toBeGreaterThanOrEqual(RULES.deadlift.stillLongMs / 1000 - 0.07);
      expect(o.call).toBe('close borderline_lockout');
    }
  });

  it('warden-350-fail: cut at 13.93 s, then no one seen out to 16 s: Down! from the 12 s clock, and his hip never reaches 140°', () => {
    // The clip is spliced at 14.0 s: its 14.00 s frame is the next scene, him standing (174°/177°). So the
    // stretch is cut at 13.93 s and padded with empty frames, as the phone would see if he walked off.
    const o = out('warden-350-fail');
    expect(o.windowS).toBeCloseTo(3.67, 2);
    expect(o.downWhy).toBe('clock');
    expect(o.downS! - o.windowS!).toBeCloseTo(RULES.deadlift.noLockoutMs / 1000, 1);
    expect(o.highestHip!).toBeLessThan(RULES.deadlift.redBelowHipDeg);
  });

  // CT-ITEM-122's visibility rules (The Playner, Dec 2, B and the 6:25/6:28 rulings): on a Down! from the 12 s clock,
  // frames with no pose at all are left out of the window share; frames where she's found but reads under 0.5 count.
  it('warden-350-fail: red no_lockout. His near shoulder, hip and knee are seen on his highest-hip frame (the ankle isn’t, at 0.47)', () => {
    const o = out('warden-350-fail');
    expect(o.downWhy).toBe('clock');
    expect(o.call).toBe('red no_lockout');
    expect(o.topS).toBeCloseTo(3.93, 2);
  });

  it.each([2, 6])('warden-350-fail with %i s of no one found before the clock: still red (walking off doesn’t change it)', secs => {
    const base = ATTEMPTS.find(a => a.id === 'warden-350-fail')!;
    const o = runAttempt({ ...base, id: `warden-350-fail-${secs}s`, untilS: 15.67 - secs });
    expect(o.downWhy).toBe('clock');
    expect(o.lowVisShare).toBe(0);
    expect(o.call).toBe('red no_lockout');
  });

  it('warden-350-fail half out of shot for 4 s before the clock (found, shoulders and hips under 0.5): close visibility', () => {
    // found but not readable counts, so a referee decides. (At 2 s it's 17% of the window, under 20%, and stays red.)
    const base = ATTEMPTS.find(a => a.id === 'warden-350-fail')!;
    const o = runAttempt({ ...base, id: 'warden-350-fail-half', untilS: 11.67, padFound: true });
    expect(o.lowVisShare).toBeGreaterThan(RULES.visibilityCloseCallShare);
    expect(o.repCall).toBe('red no_lockout');
    expect(o.call).toBe('close visibility');
  });

  it('warden-350 with no pose for 1 s over its top, then found lowering under 120° and staying in shot: close visibility, never red', () => {
    // the share is only 0.08, so without "seen the whole way up" this would be red (The Playner, Dec 2, after VibeSearch)
    const base = ATTEMPTS.find(a => a.id === 'warden-350')!;
    const o = runAttempt({ ...base, id: 'warden-350-top-missed', gone: { fromS: 25.5, toS: 26.5 },
      splice: { fromS: 26.5, toS: 31.45 }, untilS: 32.4, padToS: 40, padHold: true });
    expect(o.downWhy).toBe('clock');
    expect(o.lowVisShare).toBeLessThan(RULES.visibilityCloseCallShare);
    expect(o.repCall).toBe('red no_lockout');
    expect(o.call).toBe('close visibility');
  });

  // The 0.2 s line on the clip's real timestamps, with half a frame of room (The Playner, Dec 2, after NerdCider).
  // These pin the line only, not a case a lifter could hit: no real lift goes from 126° up to lockout and back under
  // 120° in 6 frames. The frames keep the clip's own times: his poses up to 25.5 s, `missing` frames with no pose, then
  // his poses from 31.45 s (38°, lowering) to 32.4 s, then that last pose held, in shot, until the clock.
  // The worker poses every clip on a 15 fps grid, so the judge only ever sees 15 fps: there 3 missing frames (200 ms) are
  // let through and 4 (267 ms) are a gap. The 30 and 29.97 fps cases scale the clip's own times to that rate.
  it.each([[15, 3, 'red no_lockout'], [15, 4, 'close visibility'],
    [30, 6, 'red no_lockout'], [30, 7, 'close visibility'], [29.97, 6, 'red no_lockout'], [29.97, 7, 'close visibility']])(
    'at %s fps, %s missing frames over the top: %s', (fps, missing, call) => {
      const base = ATTEMPTS.find(a => a.id === 'warden-350')!;
      const p = loadPose(base.clip);
      const clip = p.frames.filter(f => f.t >= base.loadedS * 1000);
      const pre = clip.filter(f => f.t < 25500).map(f => f.p);
      const post = clip.filter(f => f.t >= 31450 && f.t <= 32400).map(f => f.p);
      const poses = [...pre, ...Array(missing).fill(null), ...post];
      while (poses.length < clip.length) poses.push(post[post.length - 1]);
      const scale = (p.fps ?? 30) / fps;
      const frames = clip.map((f, i) => ({ t: Math.round(f.t * scale), p: poses[i] }));
      const gap = frames[pre.length + missing].t - frames[pre.length].t;
      expect(gap).toBeGreaterThanOrEqual(Math.round(missing * 1000 / fps) - 1);
      const o = runAttempt({ ...base, id: `warden-350-${missing}-at-${fps}`, loadedS: Math.round(base.loadedS * 1000 * scale) / 1000, untilS: 99 },
        { ...p, fps, frames } as typeof p);
      expect(o.downWhy).toBe('clock');
      expect(o.call).toBe(call);
    });

  it('warden-350, a clean lift whose pose is lost on the way up (25.3 s, hip 126°) until the clock: close visibility, never red', () => {
    // no-pose frames are left out only once she's found lowering the bar (hip back under 120°); he never is, so they count
    const base = ATTEMPTS.find(a => a.id === 'warden-350')!;
    const o = runAttempt({ ...base, id: 'warden-350-lost', gone: { fromS: 25.3, toS: 99 }, padToS: 40 });
    expect(o.downWhy).toBe('clock');
    expect(o.repCall).toBe('red no_lockout');
    expect(o.lowVisShare).toBeGreaterThan(RULES.visibilityCloseCallShare);
    expect(o.call).toBe('close visibility');
  });

  it('warden-350, a clean lift, with its top’s shoulders and hips under 0.5: close visibility, never red (VibeSearch’s case)', () => {
    const base = ATTEMPTS.find(a => a.id === 'warden-350')!;
    const o = runAttempt({ ...base, id: 'warden-350-top-unseen', unseen: { fromS: 26.5, toS: 29.0 } });
    expect(o.call).toBe('close visibility');
  });
});

// When the judge never sees her bent under 90° (the worker's poses missed her set-up), its window opens from her first
// found frame under 140°, once her hip rises 2% of her torso; with no such frame it's close `visibility`, never red.
// The phone's caller keeps its 90° rule (plan 3.4, CT-ITEM-122, The Playner, Dec 2, 8:14 AM, after NerdCider).
describe('a judge window that would never open', () => {
  it.each([['warden-350', 'close borderline_lockout'], ['raj-220', 'white'], ['demo rep 1', 'white'], ['demo rep 2', 'white'],
    ['dvids-deadlift', 'white'], ['yz-deadlift', 'white'], ['warden-360', 'close borderline_lockout']])(
    '%s with no pose before her hip passes 100° on the way up: %s, with a judged frame', (id, call) => {
      const o = runWithoutSetUp(ATTEMPTS.find(a => a.id === id)!);
      expect(o.call).toBe(call);
      expect(o.v.judgedFrameMs).not.toBeNull();
      expect((o.v.measures.window_ms as number[])[0]).toBeGreaterThan(o.missedUntil);
    });

  // production poses 5 a second, then 15 a second near the judge's marks and the commands (plan 2.3)
  it.each(ATTEMPTS.map(a => [a.id, runAttempt(a).call]))('%s on production’s frame grid: %s, as on the full track', (id, call) => {
    const o = prodGrid(ATTEMPTS.find(a => a.id === id)!);
    expect(o.call).toBe(call);
    expect(o.v.judgedFrameMs).not.toBeNull();
  });

  it('warden-350-fail on production’s grid: the caller never sees him under 90°, the judge opens from 140°, and it’s red on his highest hip', () => {
    const o = prodGrid(ATTEMPTS.find(a => a.id === 'warden-350-fail')!);
    // the phone's caller, on every frame, saw him bent; the judge's, on production's frames, doesn't
    const judges = new DeadliftCaller(o.p, RULES);
    for (const f of o.grid) judges.feed(f);
    expect(o.windowAt).not.toBeNull();
    expect(judges.windowAt).toBeNull();
    expect(o.call).toBe('red no_lockout');
    expect(o.v.measures.lockout_hip_deg as number).toBeLessThan(RULES.deadlift.redBelowHipDeg);
  });

  it('no found frame under 140° between "Bar is loaded." and "Down!": close visibility, with no judged frame', () => {
    const frames = madeUp(() => [172, 175], 14000);
    const v = judgeAttempt(frames, { ...D, duration: 14 }, 'deadlift', { loaded: 0, down: 13000 } as never);
    expect(v.call).toEqual({ light: 'close', reason: 'visibility' });
    expect(v.judgedFrameMs).toBeNull();
  });

  it('no pose at all after "Bar is loaded.": close visibility, never red', () => {
    const frames = madeUp(() => [172, 175], 14000).map(f => (f.t > 0 ? { ...f, p: null } : f));
    const v = judgeAttempt(frames, { ...D, duration: 14 }, 'deadlift', { loaded: 0, down: 13000 } as never);
    expect(v.call).toEqual({ light: 'close', reason: 'visibility' });
  });

  it('a failed pull never seen under 90° (set-up at hip 110°, stalls at 128°, lowered): the caller opens nothing, the judge reds it on her highest hip', () => {
    const track = (t: number): [number, number] => t < 2000 ? [110, 80]
      : t < 3000 ? [ramp(t, 2000, 3000, 110, 128), ramp(t, 2000, 3000, 80, 120)]
      : t < 5000 ? [128, 120] : [ramp(t, 5000, 6000, 128, 105), ramp(t, 5000, 6000, 120, 80)];
    const frames = madeUp(track, 16000);
    const caller = new DeadliftCaller(D, RULES);
    for (const f of frames) caller.feed(f);
    expect(caller.windowAt).toBeNull();
    const v = judgeAttempt(frames, { ...D, duration: 16 }, 'deadlift', { loaded: 0, down: 15000 } as never);
    expect(v.call).toEqual({ light: 'red', reason: 'no_lockout' });
    expect((v.measures.window_ms as number[])[0]).toBeGreaterThan(2000);
    expect(Math.round(v.measures.lockout_hip_deg as number)).toBe(128);
  });
});

/** A made-up side-on deadlift at 30 fps: `track` gives her hip and knee at each time (ms). */
function madeUp(track: (t: number) => [number, number], untilMs: number): Frame[] {
  const out: Frame[] = [];
  for (let t = 0; t <= untilMs; t += 1000 / 30) {
    const [hipDeg, kneeDeg] = track(t);
    out.push({ t: Math.round(t), p: body({ hipDeg, kneeDeg }) } as Frame);
  }
  return out;
}
const D = { w: 1000, h: 1000, fps: 30 };
const ramp = (t: number, t0: number, t1: number, a: number, b: number) => a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));

function runMadeUp(frames: Frame[]) {
  const caller = new DeadliftCaller(D, RULES);
  let cmd: { cmd: string; t: number; noLockout?: boolean; soft?: boolean } | null = null;
  for (const f of frames) { const c = caller.feed(f); if (c?.cmd === 'down') { cmd = c; break; } }
  const ct: Record<string, number> = { loaded: 0 };
  if (caller.downAt !== null) ct.down = caller.downAt;
  const v = judgeAttempt(frames, { ...D, duration: frames[frames.length - 1].t / 1000 } as never, 'deadlift', ct as never);
  return { caller, cmd, v };
}

describe('made-up tracks (item 122, The Playner, Dec 2)', () => {
  it('a stall at 155° for 0.3 s, then up to 175°: Down! only at the top, and white', () => {
    // set-up bent 1 s, pull to 155° by 1.7 s, stall to 2.0 s, finish to 175° by 2.4 s, then stand
    const frames = madeUp(t => {
      if (t < 1000) return [70, 100];
      if (t < 1700) return [ramp(t, 1000, 1700, 70, 155), ramp(t, 1000, 1700, 100, 165)];
      if (t < 2000) return [155, 165];
      return [ramp(t, 2000, 2400, 155, 175), ramp(t, 2000, 2400, 165, 178)];
    }, 6000);
    const { cmd, v } = runMadeUp(frames);
    expect(cmd?.noLockout).toBeFalsy();
    expect(cmd!.t).toBeGreaterThanOrEqual(2400 + RULES.deadlift.stillShortMs - RULES.deadlift.stillSlackMs);
    expect(cmd!.t).toBeLessThan(2400 + RULES.deadlift.stillLongMs);
    expect(cmd!.soft).toBeFalsy();
    expect(v.call.light).toBe('white');
    expect(v.measures.down_soft).toBeUndefined();
  });

  it('a still top at 145°: Down! 0.8 s after she stops opening, soft, a close call, and the 12 s clock never fires', () => {
    const frames = madeUp(t => {
      if (t < 1000) return [70, 100];
      if (t < 1800) return [ramp(t, 1000, 1800, 70, 145), ramp(t, 1000, 1800, 100, 170)];
      return [145, 170];
    }, 15000);
    const { caller, cmd, v } = runMadeUp(frames);
    expect(cmd?.noLockout).toBeFalsy();
    expect(cmd!.t).toBeGreaterThanOrEqual(1800 + RULES.deadlift.stillLongMs - RULES.deadlift.stillSlackMs);
    expect(cmd!.t).toBeLessThanOrEqual(1800 + RULES.deadlift.stillLongMs + 34);
    expect(cmd!.soft).toBe(true);
    expect(caller.downAt! - caller.windowAt!).toBeLessThan(RULES.deadlift.noLockoutMs);
    expect(v.call).toEqual({ light: 'close', reason: 'borderline_lockout' });
    expect(v.measures.down_soft).toBe(true);
  });
});

describe('the referee line on a soft Down! (item 122)', () => {
  it('shows when Down! came with her hip or knee under 160°, and not otherwise', () => {
    const soft = measuredLines('borderline_lockout', { lockout_hip_deg: 166, lockout_knee_deg: 157, down_soft: true });
    expect(soft).toContain(DEADLIFT_LINES.softDown);
    const firm = measuredLines('borderline_lockout', { lockout_hip_deg: 175, lockout_knee_deg: 175 });
    expect(firm).not.toContain(DEADLIFT_LINES.softDown);
  });
});
