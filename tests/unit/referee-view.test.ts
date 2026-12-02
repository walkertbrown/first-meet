// The referee's words and marks (5.33) and the red-light reasons a referee can pick (3.5).
import { describe, expect, it } from 'vitest';
import { barTrackOf, BENCH_LINES, closeCallTitle, liftName, measuredLines, minutes, queueLine, trackOf, weightText, whyText } from '@/lib/referee-view';
import { BAR_RULES, type BarPoint } from '@/lib/judge';
import { reasonEyebrow, reasonSentence, refereeReasons } from '@/lib/reason-words';
import type { Pt } from '@/lib/judge/pose';

describe('referee words', () => {
  it('lift names by division (3.7)', () => {
    expect(liftName('squat', 'barbell')).toBe('Squat');
    expect(liftName('squat', 'home')).toBe('Goblet squat');
    expect(liftName('bench', 'home')).toBe('Overhead press');
  });
  it('the page title: lift, attempt, weight, division; Home shows the reps', () => {
    expect(closeCallTitle({ lift: 'squat', number: 2, weight: 100, repsDeclared: null }, 'barbell', 'lb')).toBe('Squat 2 · 100 lb · Barbell');
    expect(closeCallTitle({ lift: 'bench', number: 1, weight: 12.5, repsDeclared: 10 }, 'home', 'kg')).toBe('Overhead press 1 · 12.5 kg × 10 · Home');
    expect(weightText(102.25, 'lb', null)).toBe('102.3 lb');
  });
  it('why it was sent, falling back to "the judge couldn\'t run"', () => {
    expect(whyText('borderline_depth')).toBe('Depth right on the line');
    expect(whyText(null)).toBe("The judge couldn't run");
    expect(whyText('nonsense')).toBe("The judge couldn't run");
  });
  it('the queue line, never "0 min"', () => {
    expect(queueLine([])).toBeNull();
    expect(queueLine([{ waitingS: 20 }, { waitingS: 400 }])).toBe('2 waiting · oldest 7 min');
    expect(minutes(5)).toBe(1);
  });
  it('what the judge measured', () => {
    expect(measuredLines('borderline_depth', { depth: -0.034, lockout_hip_deg: 171.6, lockout_knee_deg: 176.2 })).toEqual([
      'Depth: hip 0.03 thigh-lengths above the knee',
      'Lockout: hips 172°, knees 176°',
    ]);
    expect(measuredLines('borderline_depth', { depth: 0.05 })).toEqual(['Depth: hip 0.05 thigh-lengths below the knee']);
    expect(measuredLines('short_pause', { pause_s: 0.42 })).toEqual(['Pause: 0.4 s']);
    expect(measuredLines('judge_unavailable', null)).toEqual([]);
  });
  it('a command_times close call says only the commands line', () => {
    expect(measuredLines('command_times', { command_times: 'missing_start', depth: 0.2 })).toEqual([
      "Commands: the start command is missing. Judge this one by eye, from the clip.",
    ]);
  });
});

describe('the judge\'s marks', () => {
  const pose = (hipY: number): Pt[] => {
    const p: Pt[] = Array.from({ length: 33 }, () => [0.5, 0.5, 1] as Pt);
    p[11] = [0.4, 0.2, 1]; p[23] = [0.45, hipY, 1]; p[25] = [0.6, 0.6, 1]; p[27] = [0.6, 0.9, 1];
    p[12] = [0.9, 0.1, 1]; p[24] = [0.95, 0.15, 1]; p[26] = [0.99, 0.2, 1];
    return p;
  };
  it('shoulder, hip and knee in pixels for every frame with a pose, in time order', () => {
    const t = trackOf({ w: 1000, h: 500, frames: [{ t: 66.6, p: pose(0.62) }, { t: 0, p: pose(0.5) }, { t: 33, p: null }] }, 'left');
    expect(t).toEqual({
      w: 1000, h: 500,
      frames: [
        { t: 0, s: [400, 100], h: [450, 250], k: [600, 300] },
        { t: 67, s: [400, 100], h: [450, 310], k: [600, 300] },
      ],
    });
  });
  it('the right side when the judge used it; nothing without poses', () => {
    const t = trackOf({ w: 100, h: 100, frames: [{ t: 0, p: pose(0.5) }] }, 'right');
    expect(t!.frames[0].h).toEqual([95, 15]);
    expect(trackOf(null, 'left')).toBeNull();
    expect(trackOf({ w: 0, h: 100, frames: [{ t: 0, p: pose(0.5) }] }, 'left')).toBeNull();
    expect(trackOf({ w: 100, h: 100, frames: [{ t: 0, p: null }] }, 'left')).toBeNull();
  });
});

describe('a Barbell bench (3.4b, 5.33, look 5.13)', () => {
  const ct = { start: 1000, press: 2400, rack: 3800, plate_tap: { x: 0.5, y: 0.3, size: 0.08 } };
  it('the bar\'s pause and the line on every bench; never the pose lines', () => {
    expect(measuredLines('bench_referee', { pause_s: 0.62, depth: 0.1, press_while_sinking: false }, { commandTimes: ct })).toEqual([
      'Pause: the bar was still 0.6 s before Press!',
      "If she pressed on the phone's Press! before the bar had stopped, that's the phone's mistake: don't give a red for the pause.",
    ]);
  });
  it('Press! while sinking, and a late Press! (still or lost), each say so', () => {
    expect(measuredLines('bench_referee', { pause_s: 0, press_while_sinking: true }, { commandTimes: ct })).toContain(BENCH_LINES.sinking);
    expect(BENCH_LINES.sinking).toBe("The phone called Press! while the bar was still going down. That's the phone's mistake: don't give a red for the pause.");
    const still = measuredLines('bench_referee', {}, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'still', rack: 4000 } });
    expect(still).toEqual(['The phone called Press! late, after 1.5 s still.']);
    const lost = measuredLines('bench_referee', {}, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 4000 } });
    expect(lost).toEqual(['Pause: not measured. The phone lost the bar.', "The phone lost the bar and called Press! late. A late Press! doesn't excuse a bar that didn't stop: judge the pause by eye, from the clip. If the bar stays still on her chest for 0.5 s or more, that's a good pause. If it touches and goes straight back up (still for less than 0.3 s), that's red for the pause. In between, give her the benefit of the doubt."]);
  });
  it('no Press! at all, with the track not lost (3.4d step 11.3): the pause by eye, with its numbers', () => {
    expect(BENCH_LINES.noPress).toBe("The phone never called Press! Judge the pause by eye, from the clip. If the bar stays still on her chest for 0.5 s or more, that's a good pause. If it touches and goes straight back up (still for less than 0.3 s), that's red for the pause. In between, give her the benefit of the doubt.");
    expect(measuredLines('bench_referee', { pause_s: null }, { commandTimes: { start: 1000, rack: 3800 } })).toEqual([BENCH_LINES.noPress]);
    // not with a Press! on time or late, and not when the bar was lost (its own lines say so)
    expect(measuredLines('bench_referee', { pause_s: 0.62 }, { commandTimes: ct })).not.toContain(BENCH_LINES.noPress);
    expect(measuredLines('bench_referee', {}, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'still', rack: 4000 } })).not.toContain(BENCH_LINES.noPress);
    expect(measuredLines('bench_referee', {}, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 4000 } })).not.toContain(BENCH_LINES.noPress);
    expect(measuredLines('bench_referee', { pause_lost: true }, { commandTimes: { start: 1000, rack: 3800 } })).not.toContain(BENCH_LINES.noPress);
    expect(measuredLines('bench_referee', { bar_path: 'none' }, { commandTimes: { start: 1000, rack: 3800 } })).not.toContain(BENCH_LINES.noPress);
  });
  it('a lost bar never shows a pause or a sinking line, even from measures stored before 5.33 said so (item 107)', () => {
    const lostCt = { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 4000 };
    const lines = measuredLines('bench_referee', { pause_s: 0, press_while_sinking: true }, { commandTimes: lostCt });
    expect(lines).toEqual([BENCH_LINES.pauseLost, BENCH_LINES.lateLost]);
    expect(lines.some(l => l.includes('still 0.0 s'))).toBe(false);
    expect(lines).not.toContain(BENCH_LINES.sinking);
  });
  it("the phone's-mistake line only where Press! came on time (5.33, Dec 2): not with no Press!, not with a late one", () => {
    expect(measuredLines('bench_referee', { pause_s: 0.62 }, { commandTimes: ct })).toContain(BENCH_LINES.every);
    for (const c of [{ start: 1000, rack: 3800 }, { start: 1000, press_late: 3000, press_late_why: 'still', rack: 4000 }, { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 4000 }])
      expect(measuredLines('bench_referee', { pause_s: null }, { commandTimes: c })).not.toContain(BENCH_LINES.every);
    expect(measuredLines('bench_referee', {}, { commandTimes: null })).not.toContain(BENCH_LINES.every);
  });
  it("the server's path lost or stuck near the pause (item 108, 5.33): not measured, no red for the pause, no sinking line", () => {
    expect(BENCH_LINES.lostNear).toBe("The phone lost the bar around the pause, so its Press! may have come early. If she pressed on or after the call, don't give a red for the pause.");
    const lines = measuredLines('bench_referee', { pause_s: null, press_while_sinking: true, pause_lost: true }, { commandTimes: ct });
    expect(lines).toEqual([BENCH_LINES.pauseLost, BENCH_LINES.every, BENCH_LINES.lostNear]);
    expect(lines).not.toContain(BENCH_LINES.sinking);
    // the old line (2:16 AM) is gone: "judge it by eye" left her red on a tick 3 frames early (IA0P rep 3)
    expect(lines).not.toContain('The phone lost the bar around the pause. Judge the pause by eye, from the clip.');
    // with a late Press! for still (IA0P rep 1): both lines, each true
    const still = measuredLines('bench_referee', { pause_lost: true }, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'still', rack: 4000 } });
    expect(still).toEqual([BENCH_LINES.pauseLost, 'The phone called Press! late, after 1.5 s still.', BENCH_LINES.lostNear]);
    // a late Press! for lost already says the phone lost the bar: not twice
    const lost = measuredLines('bench_referee', { pause_lost: true }, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 4000 } });
    expect(lost).toEqual([BENCH_LINES.pauseLost, BENCH_LINES.lateLost]);
    // not lost: unchanged
    expect(measuredLines('bench_referee', { pause_s: 0.62, pause_lost: false }, { commandTimes: ct })).not.toContain(BENCH_LINES.lostNear);
  });
  it("item 116: Rack! 3 s after a loss (rack_why lost) gets 5.33's lockout line; up and no_rep never do", () => {
    expect(BENCH_LINES.rackLost).toBe("The phone lost the bar during the press and called Rack! 3 s later. Judge the lockout by eye, from the clip. If she was still pressing up when Rack! came, that's the phone's mistake: don't give a red for the lockout.");
    const lines = (why?: string) => measuredLines('bench_referee', { pause_s: 0.62 }, { commandTimes: { start: 1000, press: 3000, rack: 7500, ...(why ? { rack_why: why } : {}) } });
    expect(lines('lost')).toEqual(['Pause: the bar was still 0.6 s before Press!', BENCH_LINES.every, BENCH_LINES.rackLost]);
    for (const why of ['up', 'no_rep', undefined]) expect(lines(why)).not.toContain(BENCH_LINES.rackLost);
    // with a late Press! for lost too: both lines, each about its own command
    const both = measuredLines('bench_referee', {}, { commandTimes: { start: 1000, press_late: 3000, press_late_why: 'lost', rack: 7000, rack_why: 'lost' } });
    expect(both).toEqual([BENCH_LINES.pauseLost, BENCH_LINES.lateLost, BENCH_LINES.rackLost]);
  });
  it("item 116: the referee bot is sent the same line, only on rack_why lost (5.33)", async () => {
    const { attemptWords } = await import('@/lib/referee/bot');
    const words = (why: string) => attemptWords({ lift: 'bench', division: 'barbell', ageGroup: null, weight: 60, units: 'kg', repsDeclared: null,
      reason: 'bench_referee', measures: { pause_s: 0.62 }, commandTimes: { start: 1000, press: 3000, rack: 7500, rack_why: why }, bench: true, frames: 12 });
    expect(words('lost')).toContain(`- ${BENCH_LINES.rackLost}`);
    expect(words('up')).not.toContain('called Rack! 3 s later');
    expect(words('no_rep')).not.toContain('called Rack! 3 s later');
  });
  it("3.4d step 11 (Run 1 again's miss, item 2): the bot gets the by-eye pause lines without their last sentence; people keep it", async () => {
    const { attemptWords, BOT_DROPS, promptMd } = await import('@/lib/referee/bot');
    expect(BENCH_LINES.noPress.endsWith(BOT_DROPS)).toBe(true);
    expect(BENCH_LINES.lateLost.endsWith(BOT_DROPS)).toBe(true);
    const words = (ct: Record<string, unknown>) => attemptWords({ lift: 'bench', division: 'barbell', ageGroup: null, weight: 60, units: 'kg', repsDeclared: null,
      reason: 'bench_referee', measures: {}, commandTimes: ct, bench: true, frames: 12 });
    const none = words({ start: 1000, rack: 4000 });
    expect(none).toContain(`- ${BENCH_LINES.noPress.slice(0, -BOT_DROPS.length)}\n`);
    expect(none).not.toContain('In between');
    const lost = words({ start: 1000, press_late: 3000, press_late_why: 'lost', rack: 6000 });
    expect(lost).toContain(`- ${BENCH_LINES.lateLost.slice(0, -BOT_DROPS.length)}\n`);
    expect(lost).not.toContain('In between');
    // the prompt: 0.5 s counted as (still frames - 1) / 15, and no band
    const p = promptMd().replace(/\s+/g, ' ');
    expect(p).toContain('counted as (still frames − 1) ÷ 15 s in the bar up close');
    expect(p).toContain('Anything shorter is red `no_pause`.');
    expect(p).not.toContain('Between 0.3 and 0.5 s');
  });
  it('a command_times bench is still only the commands line', () => {
    expect(measuredLines('command_times', { command_times: 'missing_start' }, { commandTimes: {} })).toEqual(['Commands: the start command is missing. Judge this one by eye, from the clip.']);
  });

  // a bench in a 1000 x 1000 frame, 100 ms a point: on the hooks at 0.30, down to 0.50, a pause, back up;
  // a 2 px wobble so the stuck-track rule never fires, and the tracker lost it from 3000 to 3200 ms
  const ok = BAR_RULES.lostScore + 0.05, lostScore = Math.max(0, BAR_RULES.lostScore - 0.2);
  const yAt = (t: number) => (t <= 1000 ? 0.3 : t <= 2000 ? 0.3 + 0.2 * (t - 1000) / 1000 : t <= 2600 ? 0.5 : t <= 3600 ? 0.5 - 0.2 * (t - 2600) / 1000 : 0.3);
  const path: BarPoint[] = [];
  for (let t = 0; t <= 4500; t += 100) path.push([t, 0.5, +(yAt(t) + (t / 100 % 2 ? 0.002 : 0)).toFixed(4), t >= 3000 && t <= 3200 ? lostScore : ok]);
  const bar = { w: 1000, h: 1000, path };

  it('the plate\'s path in pixels breaks where the bar was lost; a tick for each command on the path', () => {
    const b = barTrackOf(bar, ct, { press_while_sinking: false })!;
    expect(b.w).toBe(1000);
    expect(b.segs).toHaveLength(2);
    expect(b.segs[0].at(-1)).toEqual([500, yAt(2900) * 1000 + 2]);
    expect(b.segs[1][0]).toEqual([500, yAt(3300) * 1000 + 2]);
    expect(b.ticks.map(t => [t.label, t.x, Math.round(t.y), t.wide])).toEqual([['START!', 500, 300, false], ['PRESS!', 500, 500, false], ['RACK!', 500, 300, false]]);
  });
  it('Press! while sinking makes the Press! tick wide; a late Press! in the lost stretch sits on the last point seen', () => {
    expect(barTrackOf(bar, ct, { press_while_sinking: true })!.ticks.find(t => t.cmd === 'press')!.wide).toBe(true);
    const late = barTrackOf(bar, { start: 1000, press_late: 3100, press_late_why: 'lost', rack: 3800 }, null)!;
    const p = late.ticks.find(t => t.cmd === 'press')!;
    expect([p.label, p.y]).toEqual(['PRESS!', yAt(2900) * 1000 + 2]);
  });
  it('a Rack! on a lost bar (rack_why lost, item 116; look 5.14c) sits on the last point seen, the same tick as any other', () => {
    // seen until 3000 ms mid-press, lost for good after, Rack! 3 s later
    const lostAfter = { ...bar, path: path.map(q => (q[0] > 2900 ? ([q[0], q[1], q[2], lostScore] as BarPoint) : q)) };
    const b = barTrackOf(lostAfter, { start: 1000, press: 2600, rack: 5900, rack_why: 'lost' }, null)!;
    const r = b.ticks.find(t => t.cmd === 'rack')!;
    expect([r.label, r.x, r.y, r.wide]).toEqual(['RACK!', 500, yAt(2900) * 1000 + 2, false]);
    expect(Object.keys(r).sort()).toEqual(['cmd', 'label', 'wide', 'x', 'y']);
  });
  it('the Press! tick is not wide when the pause was not measured (item 108)', () => {
    expect(barTrackOf(bar, ct, { press_while_sinking: true, pause_lost: true })!.ticks.find(t => t.cmd === 'press')!.wide).toBe(false);
  });
  it('nothing to draw without a path or commands', () => {
    expect(barTrackOf(null, ct, null)).toBeNull();
    expect(barTrackOf(bar, null, null)).toBeNull();
    expect(barTrackOf({ w: 0, h: 1000, path }, ct, null)).toBeNull();
  });
});

describe('the reasons a referee can give', () => {
  it('depth on the squat, the pause on the press, a hitch on the deadlift', () => {
    expect(refereeReasons('squat')).toContain('depth');
    expect(refereeReasons('squat')).not.toContain('no_pause');
    expect(refereeReasons('bench')).toContain('no_pause');
    expect(refereeReasons('bench')).not.toContain('depth');
    expect(refereeReasons('deadlift')).toContain('downward');
    for (const lift of ['squat', 'bench', 'deadlift']) expect(refereeReasons(lift)).toHaveLength(5);
    // Home's press is the overhead press (5.34): no "Press!", so no pause to miss
    expect(refereeReasons('bench', 'home')).toEqual(['no_lockout', 'moved_feet', 'weight_not_shown', 'not_whole_lift']);
  });
  it('the sentence fits the lift and division', () => {
    expect(reasonSentence('no_lockout', 'bench', 'barbell')).toMatch(/elbows lock/);
    expect(reasonSentence('no_lockout', 'squat', 'barbell')).toMatch(/stand all the way up/);
    expect(reasonSentence('no_lockout', 'bench', 'home')).toBe("Your arms didn't straighten enough overhead, or didn't stay still at the top. Next time, press until your elbows are straight and hold it for a moment.");
    expect(reasonSentence('no_pause', 'bench', 'barbell')).toMatch(/rest on your chest/);
  });
  it('a Home red names the rep', () => {
    expect(reasonEyebrow('depth', 6)).toBe('REP 6 · DEPTH');
    expect(reasonEyebrow('downward', null)).toBe('HITCH');
  });
});
