// The judged set's result lines (5.17, look 5.14c §2): whites, the all-white line with the raised cap, and the
// bench's marks with the referee line.
import { describe, expect, it } from 'vitest';
import { DONE_WORDS, JUDGED_WORDS, SESSION_WORDS, TODAY_WORDS, judgedLines } from '@/lib/training-words';

const base = { division: 'barbell' as const, bench: false, units: 'lb', raised: null };

describe('judgedLines', () => {
  it('counts whites, and a too-close rep is never a white', () => {
    expect(judgedLines({ ...base, calls: ['white', 'close', 'red'] })).toEqual({ line: '1 of 3 reps with white lights.', all: null, small: null });
  });
  it('all white, with and without a raised cap, both divisions', () => {
    expect(judgedLines({ ...base, calls: ['white', 'white'] }).all).toBe('All white.');
    expect(judgedLines({ ...base, calls: ['white'], raised: { cap: 135, weight: 135 } }).all).toMatch(/^All white\. You can lift up to 135 .* on meet day\.$/);
    expect(judgedLines({ ...base, division: 'home', units: 'kg', calls: ['white', 'white'], raised: { cap: 12, weight: 10 } }).all)
      .toMatch(/^All white\. 12 reps at 10 .* is now yours for meet day\.$/);
  });
  it('the bench: marks, never lights, and always the referee line', () => {
    const r = judgedLines({ ...base, bench: true, calls: ['white', 'red'] });
    expect(r).toEqual({ line: '1 of 2 reps back up on the call.', all: null, small: JUDGED_WORDS.benchSmall });
    expect(judgedLines({ ...base, bench: true, calls: ['white', 'white'] }).all).toBe('Every rep back up.');
    expect(judgedLines({ ...base, bench: true, calls: ['white'], raised: { cap: 95, weight: 95 } }).all).toMatch(/^Every rep back up\. You can bench up to 95 .* on meet day\.$/);
  });
  it('labels for screen readers', () => {
    expect(JUDGED_WORDS.lampsLabel(1)).toBe('Your rep, left to right');
    expect(JUDGED_WORDS.lampsLabel(3)).toBe('Your 3 reps, left to right');
    expect(JUDGED_WORDS.markLabel(2, false)).toBe('Rep 2, not back up');
  });
});

describe('the judged set’s ruled words (5.17, Dec 3)', () => {
  it('keeping the clip, and no rep seen', () => {
    expect([JUDGED_WORDS.keeping, JUDGED_WORDS.kept, JUDGED_WORDS.keepFailed, JUDGED_WORDS.noRep]).toEqual([
      'Keeping your clip…', 'Clip kept.', 'Couldn’t keep the clip. Check your connection and try again.', 'We didn’t see a rep. Try again when you’re ready.',
    ]);
  });
});

describe('session words NerdCider flagged at df4db00 (items 5, 6; Q6; The Playner\'s notes, Dec 4)', () => {
  it('the last set says 4.3\'s words', () => {
    expect(SESSION_WORDS.lastSetHelp).toBe('Last set: as many good reps as you can. Stop when you could still do 2 more.');
  });
  it('the too-heavy note and the bar retry line, 95 or 40 kg', () => {
    expect(SESSION_WORDS.tooHeavyNote('lb')).toBe('We’ll switch you to the bar once you can pull 95 for 8. Try it any session.');
    expect(SESSION_WORDS.tooHeavyNote('kg')).toBe('We’ll switch you to the bar once you can pull 40 kg for 8. Try it any session.');
    expect(SESSION_WORDS.barNow('lb')).toBe('You pulled 95 for 8, so your deadlift is on the bar now. Too heavy? Tap “Too heavy to start” any time.');
    expect(SESSION_WORDS.barNow('kg')).toMatch(/^You pulled 40 kg for 8,/);
  });
  it('finder sets are "Set <k>: <reps> reps"', () => {
    expect(SESSION_WORDS.finderSet(2, 8)).toBe('Set 2: 8 reps');
  });
  it('Today\'s title: two lifts, or every lift in week 12', () => {
    expect(TODAY_WORDS.title(['Squat', 'Bench press'])).toBe('Today: Squat and Bench press');
    expect(TODAY_WORDS.title(['Squat', 'Bench press', 'Deadlift'])).toBe('Today: Squat, Bench press and Deadlift');
  });
});

it('Session done: a judged bench\'s small marks say how many came back up (item 8, look 5.14c §2)', () => {
  expect(DONE_WORDS.marksLabel(4, 5)).toBe('4 of 5 reps back up');
});

describe('bell how-to (Q1)', () => {
  it('gives the bell words to a Home lifter pressing one bell, and the pair words otherwise', async () => {
    const { howTo } = await import('@/lib/training-words');
    expect(howTo('home', 'overhead_press', true)[0]).toMatch(/bell by its handle/);
    expect(howTo('home', 'overhead_press', false)[0]).toMatch(/Dumbbells at your shoulders/);
    expect(howTo('barbell', 'overhead_press', true)).toEqual(howTo('barbell', 'overhead_press', false));
  });
});
