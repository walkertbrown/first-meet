// The judged set's result lines (5.17, look 5.14c §2): whites, the all-white line with the raised cap, and the
// bench's marks with the referee line.
import { describe, expect, it } from 'vitest';
import { JUDGED_WORDS, judgedLines } from '@/lib/training-words';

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
