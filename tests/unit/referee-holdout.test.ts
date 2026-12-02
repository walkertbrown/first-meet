// The held-back split after run 1 (3.4d step 11): old clips keep their side; with --any-reds the new clips are split
// with no sure-red minimum (The Playner, Dec 2, 4:19 AM).
import { describe, expect, it } from 'vitest';
import { holdout, type Attempt, type Pin } from '../referee-bot/build-set';

const at = (id: string, source: string, call: string, group = 'squat and deadlift') =>
  ({ id, source, call, group }) as unknown as Attempt;
const old = [at('o1', 'old-a', 'red:no_pause', 'bench red'), at('o2', 'old-b', 'white', 'bench white'), at('o3', 'old-c', 'white', 'bench white')];
const fresh = [at('n1', 'new-a', 'white'), at('n2', 'new-b', 'white'), at('n3', 'new-c', 'red:no_lockout'), at('n4', 'new-c', 'white'), at('n5', 'new-d', 'white')];
const pin: Pin = { from: 'run 1', known: ['old-a', 'old-b', 'old-c'], clips: ['old-b'] };

describe('holdout, pinned', () => {
  it('keeps the 2-red minimum on the new clips unless told', () => {
    expect(() => holdout([...old, ...fresh], 1, pin)).toThrow('no seed holds back 2 sure reds');
  });
  it('with anyReds splits a third of the new clips, rounded up, and keeps every old side', () => {
    const h = holdout([...old, ...fresh], 1, { ...pin, anyReds: true });
    expect(h.seed).toBe(1);
    expect(h.clips).toContain('old-b');
    expect(h.clips).not.toContain('old-a');
    expect(h.clips).not.toContain('old-c');
    expect(h.clips.filter(c => c.startsWith('new-'))).toHaveLength(2);
    // a clip's attempts go together
    expect(h.attempts.includes('n3')).toBe(h.attempts.includes('n4'));
  });
});
