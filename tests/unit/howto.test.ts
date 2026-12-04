// "How to do it" drawings and words (plan 5.16, 4.1, 4.6, 5.34; look 7, Imagery, "How-to drawings").
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import movements from '../../content/movements.json';
import { HowTo, WarmupDrawing, MOVEMENTS } from '@/components/howto';
import { FRAMES, LEN, type Frame, type P } from '@/lib/howto-poses';

const keys = Object.keys(movements);
const lifts = keys.filter((k) => MOVEMENTS[k].kind !== 'warmup');
const warmups = keys.filter((k) => MOVEMENTS[k].kind === 'warmup');
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const svgs = (html: string) => html.match(/<svg/g)?.length ?? 0;

describe('content/movements.json', () => {
  it('has every movement the program names, and the five warm-ups in order', () => {
    expect(lifts.sort()).toEqual([
      'bench', 'box_squat', 'db_deadlift', 'deadlift', 'floor_press', 'glute_bridge', 'goblet_box_squat',
      'goblet_squat', 'home_deadlift', 'overhead_press', 'row', 'split_squat', 'squat',
    ]);
    expect(warmups).toEqual(['march', 'chair_squat', 'hip_hinge', 'arm_circles', 'light_sets']);
  });

  it('gives every lift a name, three short lines and three frames', () => {
    for (const k of lifts) {
      const m = MOVEMENTS[k];
      if (!('howto' in m)) throw new Error(k);
      expect(m.name, k).toBeTruthy();
      expect(m.howto, k).toHaveLength(3);
      for (const line of m.howto) expect(line.length, `${k}: ${line}`).toBeLessThanOrEqual(72);
      expect(m.frames, k).toBe(3);
      expect(FRAMES[k], k).toHaveLength(3);
    }
  });

  it('gives every warm-up its 4.1 line and one or two frames', () => {
    for (const k of warmups) {
      const m = MOVEMENTS[k];
      if (!('text' in m)) throw new Error(k);
      expect(m.text, k).toBeTruthy();
      expect([1, 2], k).toContain(m.frames);
      expect(FRAMES[k], k).toHaveLength(m.frames);
    }
    expect(warmups.map((k) => (MOVEMENTS[k] as { text: string }).text).slice(0, 4)).toEqual([
      'March in place, 1 minute.', 'Bodyweight squats to a chair, 10.', 'Hip hinges with hands on hips, 10.', 'Arm circles, 10 each way.',
    ]);
  });

  it("uses the plan's own words where it gives them", () => {
    const lines = (k: string) => (MOVEMENTS[k] as { howto: string[] }).howto;
    expect(lines('squat')).toEqual(['Feet shoulder-width, toes out a little.', 'Sit back and down until your hips are below your knees.', 'Stand all the way up.']);
    expect(lines('overhead_press')).toEqual(['Dumbbells at your shoulders, palms forward.', 'Press both straight up together until your arms lock.', 'Hold it still at the top for a moment, then lower.']);
    expect(lines('floor_press')).toEqual(['Lie on the floor, knees bent, a dumbbell in each hand at your chest.', 'Press straight up until your arms lock.', 'Lower until your elbows touch the floor.']);
    expect(MOVEMENTS.row).toMatchObject({ name: 'Dumbbell row (each arm)', homeName: 'One-arm dumbbell row' });
    expect(MOVEMENTS.home_deadlift).toMatchObject({ name: 'Deadlift' });
    expect(MOVEMENTS.db_deadlift).toMatchObject({ name: 'Dumbbell deadlift' });
  });
});

describe('HowTo and WarmupDrawing', () => {
  it('draws three frames for every lift, each under its Eyebrow, in a list read in order', () => {
    for (const k of lifts) {
      const html = renderToStaticMarkup(createElement(HowTo, { k }));
      expect(svgs(html), k).toBe(3);
      expect(html.startsWith('<ol class="howto">'), k).toBe(true);
      const brows = [...html.matchAll(/<li class="howto-step"><p class="eyebrow">([^<]*)<\/p><svg[^>]*aria-hidden="true"/g)].map((m) => m[1]);
      expect(brows, k).toEqual((MOVEMENTS[k] as { howto: string[] }).howto.map((l) => l.replace(/'/g, '&#x27;')));
      expect(html, k).toContain('viewBox="0 0 120 120"');
    }
  });

  it('draws one or two frames for every warm-up, with its line', () => {
    for (const k of warmups) {
      const html = renderToStaticMarkup(createElement(WarmupDrawing, { k }));
      expect(svgs(html), k).toBe(MOVEMENTS[k].frames);
      expect(svgs(html), k).toBeGreaterThanOrEqual(1);
      expect(svgs(html), k).toBeLessThanOrEqual(2);
      expect(html, k).toContain(`<p class="eyebrow">${(MOVEMENTS[k] as { text: string }).text}</p>`);
    }
  });

  it('draws nothing for a key it doesn’t know, or the wrong kind', () => {
    expect(renderToStaticMarkup(createElement(HowTo, { k: 'nope' }))).toBe('');
    expect(renderToStaticMarkup(createElement(HowTo, { k: 'march' }))).toBe('');
    expect(renderToStaticMarkup(createElement(WarmupDrawing, { k: 'squat' }))).toBe('');
  });

  it('puts the movement cue on the middle frame only', () => {
    for (const k of lifts) {
      const html = renderToStaticMarkup(createElement(HowTo, { k }));
      const perFrame = html.split('<svg').slice(1).map((s) => s.includes('howto-cue'));
      expect(perFrame, k).toEqual([false, true, false]);
    }
  });
});

describe('the poses, to the look’s grid', () => {
  const side = Object.entries(FRAMES).flatMap(([k, fs]) => fs.map((f, i) => [`${k} ${i + 1}`, f] as [string, Frame])).filter(([, f]) => f.view === 'side');

  it('keeps every side-on segment at its length: torso 34, thigh 26, shin 26, upper arm 18, forearm 16', () => {
    expect(side.length).toBeGreaterThan(30);
    for (const [name, f] of side) {
      for (const s of f.segs) {
        if (s.part === 'foot' || s.part === 'front') continue;
        expect(Math.abs(dist(s.a, s.b) - LEN[s.part]), `${name} ${s.part}`).toBeLessThanOrEqual(0.5);
      }
      expect(f.segs.filter((s) => s.part === 'torso'), name).toHaveLength(1);
    }
  });

  it('sits a head of radius 7 on the top of the torso, and keeps the body joined', () => {
    for (const [name, f] of side) {
      expect(f.headR, name).toBe(7);
      const torso = f.segs.find((s) => s.part === 'torso')!;
      expect(Math.abs(dist(f.head, torso.b) - 7), name).toBeLessThanOrEqual(0.5);
      for (const s of f.segs.filter((x) => x.part === 'thigh')) expect(dist(s.b, torso.a), `${name} hip`).toBeLessThanOrEqual(0.05);
      for (const s of f.segs.filter((x) => x.part === 'upper')) expect(dist(s.a, torso.b), `${name} shoulder`).toBeLessThanOrEqual(0.05);
    }
  });

  it('never bends a knee backwards', () => {
    for (const [name, f] of side) {
      for (const shin of f.segs.filter((s) => s.part === 'shin')) {
        const thigh = f.segs.find((s) => s.part === 'thigh' && dist(s.a, shin.b) < 0.05)!;
        const [ankle, knee, hip] = [shin.a, shin.b, thigh.b];
        const cross = (hip[0] - ankle[0]) * (knee[1] - ankle[1]) - (hip[1] - ankle[1]) * (knee[0] - ankle[0]);
        expect(cross, name).toBeGreaterThanOrEqual(-1);
      }
    }
  });

  it('keeps every figure and weight inside the frame, and nothing below the floor', () => {
    for (const [name, f] of Object.entries(FRAMES).flatMap(([k, fs]) => fs.map((x, i) => [`${k} ${i + 1}`, x] as const))) {
      for (const s of f.segs) for (const p of [s.a, s.b]) {
        expect(p[0], name).toBeGreaterThanOrEqual(1);
        expect(p[0], name).toBeLessThanOrEqual(119);
        expect(p[1], name).toBeGreaterThanOrEqual(1);
        expect(p[1], name).toBeLessThanOrEqual(108);
      }
      expect(f.head[1] - f.headR, name).toBeGreaterThanOrEqual(1);
      expect(f.head[1] + f.headR, name).toBeLessThanOrEqual(108.01);
      for (const w of f.weights) {
        const half = w.kind === 'plate' ? 13 : w.kind === 'dumbbell' ? 8 : 10;
        expect(w.at[0] - half, name).toBeGreaterThanOrEqual(0);
        expect(w.at[0] + half, name).toBeLessThanOrEqual(120);
        expect(w.at[1] + (w.kind === 'kettlebell' ? 27 : w.kind === 'plate' ? 13 : 5), name).toBeLessThanOrEqual(108.01);
      }
    }
  });

  it('holds every dumbbell, plate and kettlebell in a hand when the frame has arms', () => {
    for (const [name, f] of side) {
      const hands = f.segs.filter((s) => s.part === 'fore').map((s) => s.b);
      if (!hands.length || name.startsWith('squat') || name.startsWith('box_squat')) continue;
      for (const w of f.weights) {
        const near = Math.min(...hands.map((h) => dist(h, w.at)));
        expect(near, name).toBeLessThanOrEqual(w.upright ? 8 : 1);
      }
    }
  });

  it('draws the overhead press front-on, to the look’s coordinates', () => {
    const [one, two, three] = FRAMES.overhead_press;
    for (const f of [one, two, three]) {
      expect(f.view).toBe('front');
      expect(f.head).toEqual([60, 35]);
      expect(f.headR).toBe(5.6);
      expect(f.weights.map((w) => [w.kind, w.scale])).toEqual([['dumbbell', 0.8], ['dumbbell', 0.8]]);
    }
    const arms = (f: Frame) => f.segs.slice(5).flatMap((s) => [s.a, s.b]);
    expect(arms(one)).toEqual([[47, 42], [38, 53.6], [38, 53.6], [38, 40.8], [73, 42], [82, 53.6], [82, 53.6], [82, 40.8]]);
    expect(arms(two)).toEqual([[47, 42], [33, 45], [33, 45], [33, 32.2], [73, 42], [87, 45], [87, 45], [87, 32.2]]);
    expect(arms(three)).toEqual([[47, 42], [50, 15], [73, 42], [70, 15]]);
    expect(two.cues).toEqual([{ from: [33, 24], via: [33, 18], to: [33, 12] }, { from: [87, 24], via: [87, 18], to: [87, 12] }]);
    expect(one.cues).toEqual([]);
    expect(three.cues).toEqual([]);
  });
});
