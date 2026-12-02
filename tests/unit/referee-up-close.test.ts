// "The bar up close" (3.4d step 11.3, The Playner, Dec 2): one picture per Barbell bench, cut by the worker around the
// server track's lowest point. It counts against the cap, goes to the bot after the frames with its own words, and is
// never shown to people.
import { describe, expect, it } from 'vitest';
import { attemptWords, buildPrefix, UP_CLOSE_WORDS } from '@/lib/referee/bot';
import { pickFrames } from '@/lib/referee/bot-view';
import type { RefereeFrame } from '@/db/schema';

const frames: RefereeFrame[] = [
  ...Array.from({ length: 8 }, (_, n) => ({ n, t_ms: 1000 + n * 100, key: `f/${n}` })),
  { n: 8, t_ms: 1450, key: 'f/8', up_close: true },
];
const store = { get: async (key: string) => new Response(`jpeg ${key}`) };
const b64 = (s: string) => Buffer.from(s).toString('base64');

describe('the bar up close', () => {
  it('goes after the frames, with its words before it, and the ask stays last', async () => {
    const p = await buildPrefix(store, 'words', frames);
    const c = p.content as { type: string; text?: string; source?: { data: string } }[];
    expect(c[0]).toMatchObject({ type: 'text', text: 'words' });
    expect(c.slice(1, 9).map(x => x.source?.data)).toEqual(frames.slice(0, 8).map(f => b64(`jpeg ${f.key}`)));
    expect(c[9]).toEqual({ type: 'text', text: UP_CLOSE_WORDS });
    expect(c[10].source?.data).toBe(b64('jpeg f/8'));
    expect(c.at(-1)).toMatchObject({ type: 'text', text: 'Give your light.', cache_control: { type: 'ephemeral' } });
    expect(c).toHaveLength(12);
  });
  it('with none, the prefix is as before', async () => {
    const c = (await buildPrefix(store, 'words', frames.slice(0, 8))).content;
    expect(c).toHaveLength(10);
    expect(c.some(x => x.type === 'text' && x.text === UP_CLOSE_WORDS)).toBe(false);
  });
  it('the words count the frames without it, and say it follows', () => {
    const o = { lift: 'bench', division: 'barbell', ageGroup: null, weight: 60, units: 'kg', repsDeclared: null, reason: 'bench_referee', measures: null, commandTimes: null, bench: true, frames: 8 };
    expect(attemptWords({ ...o, upClose: true })).toContain('8 frames follow, in time order. Then the bar up close.');
    expect(attemptWords(o)).toContain('8 frames follow, in time order.');
    expect(attemptWords(o)).not.toContain('up close');
  });
  it('is never in the frames people see', () => {
    const near = pickFrames(frames, 1450, null);
    expect(near.map(f => f.n)).not.toContain(8);
    expect(near).toHaveLength(6);
  });
});
