// The judged set (plan 5.17), on the phone: the meet's own commands rep by rep, the meet's judge over the same frames,
// and the Barbell bench's marks (one per rep: back up on its "Press!", look 5.14c).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JudgedSetRun, marksAsLights, OPEN_SET_STOP_MS, type SetEvent } from '@/lib/judge/judged-set';
import { RULES, type Frame } from '@/lib/judge';
import { CLIPS_DIR } from '../clips/check';
import { BAR_RULES } from '@/lib/judge/bar-caller';
import { BENCH, DIMS, RACK, frame, run as runBar, type Seg } from './bar-frames';

const poses = (name: string) => JSON.parse(readFileSync(join(CLIPS_DIR, 'poses', `${name}.json`), 'utf8')) as { w: number; h: number; frames: Frame[] };
const words = (evs: SetEvent[]) => evs.flatMap(e => (e.type === 'call' ? [e.word] : e.type === 'rep' ? [`rep${e.k}`] : e.type === 'end' ? [e.key] : []));

// a press after the lift-out: down to the chest, the pause, up, held
const PRESS: Seg[] = [{ ms: 1000, to: [0.55, 0.42] }, { ms: 1300 }, { ms: 900, to: [0.55, 0.22] }, { ms: 1200 }];
// the last press: she holds at the top until "Rack!"
const LAST: Seg[] = [...PRESS.slice(0, 3), { ms: 2000 }];
// the lift-out and first press (BENCH), the presses between, then the last
const benchSet = (n: number, last: Seg[] = LAST): Seg[] => [...BENCH, ...Array.from({ length: n - 2 }, () => PRESS).flat(), ...last];

function bench(reps: number | null, segs: Seg[]) {
  const s = new JudgedSetRun(DIMS, 'bench', { division: 'barbell', reps, skipFrameCheck: true });
  const evs: SetEvent[] = [];
  for (let t = 0; t <= RULES.tryALift.goodSpotToStandTallMs + 100; t += 100) evs.push(...s.feed({ t, p: null }));
  expect(s.tapBar(frame(...RACK, 0), ...RACK)).toBe(true);
  evs.push(...runBar({ feed: (g, t) => s.feedBar(g, t) }, RACK, segs).evs);
  return { s, evs };
}

describe('the judged set', () => {
  it('Barbell bench, 3 reps: "Start!", a "Press!" each rep, "Rack!" after the third, and three marks', () => {
    const { s, evs } = bench(3, benchSet(3));
    expect(words(evs)).toEqual(['start', 'press', 'rep1', 'press', 'rep2', 'press', 'rack']);
    expect(s.ended).toBe(true);
    expect(s.result()).toEqual({ kind: 'marks', marks: [true, true, true] });
    // the clip's keys as the server reads them
    expect(Object.keys(s.ct)).toEqual(expect.arrayContaining(['loaded', 'start', 'press', 'rep_1', 'rep_2', 'rack']));
  });

  it('Barbell bench: a last rep that never comes back up is a red mark, on the no-rep rule', () => {
    const stuck: Seg[] = [{ ms: 1000, to: [0.55, 0.42] }, { ms: 1300 }, { ms: BAR_RULES.noRepMs + 500 }];
    const { s, evs } = bench(3, benchSet(3, stuck));
    expect(words(evs)).toEqual(['start', 'press', 'rep1', 'press', 'rep2', 'press', 'rack']);
    expect(s.result()).toEqual({ kind: 'marks', marks: [true, true, false] });
  });

  it('the bench marks go to judged_sets as lights: back up is white, not back up is red', () => {
    expect(marksAsLights([true, false])).toEqual([{ call: 'white', reason: null }, { call: 'red', reason: 'not_back_up' }]);
  });

  it('Home goblet squat, 3 reps: each rep counted, "Rack!" after the third, the meet judge calls all three', () => {
    const p = poses('racked-squats-side');
    const s = new JudgedSetRun(p, 'squat', { division: 'home', reps: 3, skipFrameCheck: true });
    const evs: SetEvent[] = [];
    for (const f of p.frames) { evs.push(...s.feed(f)); if (s.ended) break; }
    expect(evs.filter(e => e.type === 'rep').map(e => (e as { k: number }).k)).toEqual([1, 2, 3]);
    expect(s.ended).toBe(true);
    const r = s.result();
    expect(r?.kind).toBe('lights');
    if (r?.kind === 'lights') expect(r.lights).toHaveLength(3);
  });

  it('an open Home set (weeks 8–11) ends 8 s after her last rep, or when she taps "Done"', () => {
    const p = poses('racked-squats-side');
    const run = () => {
      const s = new JudgedSetRun(p, 'squat', { division: 'home', reps: null, skipFrameCheck: true });
      let reps = 0, t = 0;
      for (const f of p.frames) { reps += s.feed(f).filter(e => e.type === 'rep').length; t = f.t; if (s.ended) break; }
      return { s, reps, t };
    };
    const a = run();
    expect(a.s.open).toBe(true);
    expect(a.reps).toBeGreaterThanOrEqual(2);
    if (!a.s.ended) {
      const last = Math.max(...Object.entries(a.s.ct).filter(([k]) => k.startsWith('rep_')).map(([, v]) => v)) + (a.s.zero ?? 0);
      expect(a.s.tick(last + OPEN_SET_STOP_MS - 10)).toEqual([]);
      expect(a.s.tick(last + OPEN_SET_STOP_MS)).toMatchObject([{ type: 'end', key: 'rack', noRep: false }]);
      expect(a.s.ended).toBe(true);
    }
    const b = run();
    if (!b.s.ended) {
      expect(b.s.done(b.t + 100)).toMatchObject([{ type: 'end', key: 'rack' }]);
      expect(b.s.result()?.kind).toBe('lights');
    }
  });

  it('"Done" before "Bar is loaded." does nothing; a set that never started has no result', () => {
    const s = new JudgedSetRun(DIMS, 'bench', { division: 'barbell', reps: 3, skipFrameCheck: true });
    expect(s.done(1000)).toEqual([]);
    expect(s.result()).toBeNull();
  });
});
