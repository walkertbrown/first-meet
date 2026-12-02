// Plan 5.x stage step 3 (phase 6), look 6 step 2: the weight line. On every meet attempt, every lift and
// division, it asks her to let the phone see the weight, from the set-up line until "Start!".
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEET_WORDS, weightLineGoes } from '../../web/lib/stage/meet-words';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const meet = read('web/components/meet-attempt.tsx');
const css = read('web/app/stage.css');

describe('the weight line', () => {
  it('has the plan\'s words, asking for the weight to be seen, never a number read', () => {
    expect(MEET_WORDS.weight.barbell).toBe('Turn the plates toward the phone so it can see the weight.');
    expect(MEET_WORDS.weight.home).toBe('Turn your dumbbells or kettlebell toward the phone so it can see the weight.');
    for (const w of Object.values(MEET_WORDS.weight)) expect(w).not.toMatch(/\d|number|read|kg|lb/i);
  });

  it('goes on "Start!" or "Squat!", or a lift\'s first rep or end, never on "Press!"', () => {
    expect(weightLineGoes({ type: 'call', word: 'start' })).toBe(true);
    expect(weightLineGoes({ type: 'call', word: 'squat' })).toBe(true);
    expect(weightLineGoes({ type: 'call', word: 'press' })).toBe(false);
    expect(weightLineGoes({ type: 'rep' })).toBe(true);
    expect(weightLineGoes({ type: 'end' })).toBe(true);
    for (const type of ['spot', 'good-spot', 'tap-ask', 'mark', 'lost', 'loaded']) expect(weightLineGoes({ type })).toBe(false);
  });

  it('comes on every attempt with the set-up line, not on "Test your spot", and resets with the stage', () => {
    expect(meet).toContain("else { setPhase('spot'); setLine(setup); }\n    // plan 5.x stage step 3: the weight line comes with the set-up line (or where it would be), every attempt\n    if (!spotOnly) setWeightLine('on');");
    expect(meet).toContain("setLine(null); setWeightLine('off');");
    expect(meet).toContain("if (weightLineGoes(ev)) setWeightLine(w => (w === 'on' ? 'out' : w));");
  });

  it('waits behind the turning phone, and shows the division\'s words under the spot line', () => {
    expect(meet).toContain("{phase === 'spot' && line && !turnUp.on && <p className=\"spotline\" aria-live=\"polite\">{line}</p>}\n            {weightLine !== 'off' && !turnUp.on && (");
    expect(meet).toContain("<p className={`weightline${weightLine === 'out' ? ' out' : ''}`}>{home ? MEET_WORDS.weight.home : MEET_WORDS.weight.barbell}</p>");
  });

  it('is Body 17 / 25 in --stage-ink, at most 560 px, 8 px under the spot line, in over 200 ms and out over 160 ms', () => {
    expect(css).toContain('.spotstack { position: absolute; left: 20px; right: 20px; bottom: 76px; z-index: 3; display: flex; flex-direction: column; gap: 8px;');
    expect(css).toContain('.weightline { max-width: 560px; width: 100%; margin: 0 auto; text-wrap: balance; text-align: center; font-size: 17px; line-height: 25px; color: var(--stage-ink);');
    expect(css).toContain('animation: tw-in 200ms var(--ease-out); transition: opacity 160ms var(--ease-out); }');
    expect(css).toContain('.weightline.out { opacity: 0; }');
    expect(css).toContain('@media (prefers-reduced-motion: reduce) { .weightline { animation: none; transition: none; } }');
    expect(css).not.toMatch(/\.weightline[^}]*(--no-|--red|font-weight: [6-9])/);
  });
});
