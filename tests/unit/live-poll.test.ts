// /live's re-read (plan 5.6, approved Dec 3, 7:55 AM): 10 s from an hour before the platform opens until the live ends,
// 5 minutes otherwise, none while hidden, one when shown again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_FAST_MS, LIVE_SLOW_MS, livePollMs, nextPollMs, pollWindow, startCountdown, startLivePoll } from '@/lib/live-poll';

const opensAt = new Date('2027-02-26T11:00:00Z'); // Friday 6 am Eastern
const liveAt = new Date('2027-02-28T01:00:00Z'); // Saturday 8 pm Eastern
const meet = { opensAt, liveAt, streamStartedAt: null, liveMinutes: 120 };
const w = pollWindow(meet);
const from = opensAt.getTime() - 60 * 60_000, until = liveAt.getTime() + 120 * 60_000;
const S = 1000;

describe('the interval at each side of both edges', () => {
  it('the window runs from an hour before the platform opens to the end of the live', () => {
    expect(w).toEqual({ from, until });
  });
  it.each([
    ['5 minutes before the hour-before', from - 5 * 60 * S, LIVE_SLOW_MS],
    ['1 s before the hour-before', from - S, LIVE_SLOW_MS],
    ['at the hour-before', from, LIVE_FAST_MS],
    ['1 s after it', from + S, LIVE_FAST_MS],
    ['while the platform is open', opensAt.getTime() + 86_400 * S, LIVE_FAST_MS],
    ['1 s before the live ends', until - S, LIVE_FAST_MS],
    ['as the live ends', until, LIVE_SLOW_MS],
    ['1 s after it ends', until + S, LIVE_SLOW_MS],
    ['86 days out', from - 86 * 86_400 * S, LIVE_SLOW_MS],
  ])('%s', (_, now, ms) => { expect(livePollMs(w, now)).toBe(ms); });

  it('the live ends from when Soo went live, if she went live early or late', () => {
    const late = pollWindow({ ...meet, streamStartedAt: new Date(liveAt.getTime() + 10 * 60_000) });
    expect(livePollMs(late, until + S)).toBe(LIVE_FAST_MS);
    expect(livePollMs(late, until + 10 * 60 * S)).toBe(LIVE_SLOW_MS);
  });
  it('no opening time: the hour before the live; neither: never fast', () => {
    expect(pollWindow({ ...meet, opensAt: null }).from).toBe(liveAt.getTime() - 60 * 60_000);
    const none = pollWindow({ opensAt: null, liveAt: null, streamStartedAt: null, liveMinutes: 120 });
    expect(livePollMs(none, from)).toBe(LIVE_SLOW_MS);
    expect(nextPollMs(none, from)).toBe(LIVE_SLOW_MS);
  });
  it('the wait is cut short so it re-reads right at either edge', () => {
    expect(nextPollMs(w, from - 90 * S)).toBe(90 * S);
    expect(nextPollMs(w, until - 4 * S)).toBe(4 * S);
    expect(nextPollMs(w, from - 10 * 60 * S)).toBe(LIVE_SLOW_MS);
  });
});

class Doc extends EventTarget { visibilityState: DocumentVisibilityState = 'visible'; }

describe('hidden and shown', () => {
  let doc: Doc, refresh: ReturnType<typeof vi.fn>, stop: () => void;
  const show = (v: DocumentVisibilityState) => { doc.visibilityState = v; doc.dispatchEvent(new Event('visibilitychange')); };
  const start = (at: number) => { vi.setSystemTime(at); stop = startLivePoll(w, refresh, doc as unknown as Document); };
  beforeEach(() => { vi.useFakeTimers(); doc = new Doc(); refresh = vi.fn(); });
  afterEach(() => { stop?.(); vi.useRealTimers(); });

  it('far out: once every 5 minutes, not every 10 s', () => {
    start(from - 86 * 86_400 * S);
    vi.advanceTimersByTime(LIVE_SLOW_MS - S);
    expect(refresh).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(S);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2 * LIVE_SLOW_MS);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
  it('near meet night: every 10 s', () => {
    start(opensAt.getTime());
    vi.advanceTimersByTime(60 * S);
    expect(refresh).toHaveBeenCalledTimes(6);
  });
  it('crossing the hour-before: re-reads at the edge, then every 10 s', () => {
    start(from - 2 * 60 * S);
    vi.advanceTimersByTime(2 * 60 * S);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30 * S);
    expect(refresh).toHaveBeenCalledTimes(4);
  });
  it('crossing the end of the live: re-reads at the end, then every 5 minutes', () => {
    start(until - 5 * S);
    vi.advanceTimersByTime(5 * S);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LIVE_SLOW_MS - S);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(S);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('hidden: no re-reads; shown again: one at once, then the interval from there', () => {
    start(opensAt.getTime());
    show('hidden');
    vi.advanceTimersByTime(10 * 60 * S);
    expect(refresh).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(3 * S);
    show('visible');
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LIVE_FAST_MS - S);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(S);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('stopped: no more re-reads, and showing the tab does nothing', () => {
    start(opensAt.getTime());
    stop();
    vi.advanceTimersByTime(60 * S);
    show('hidden'); show('visible');
    expect(refresh).toHaveBeenCalledTimes(0);
  });
});

describe('the countdown re-reads the moment it reaches zero', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('ticks every second, re-reads once at zero, then stops', () => {
    vi.setSystemTime(liveAt.getTime() - 3 * S);
    const ticks: number[] = [], refresh = vi.fn();
    const stop = startCountdown(liveAt.getTime(), n => ticks.push(n), refresh);
    expect(ticks).toEqual([liveAt.getTime() - 3 * S]);
    vi.advanceTimersByTime(2 * S);
    expect(refresh).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(S);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ticks.at(-1)).toBe(liveAt.getTime());
    vi.advanceTimersByTime(60 * S);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ticks).toHaveLength(4);
    stop();
  });
  it('a page opened days out re-reads at zero, not 5 minutes later', () => {
    vi.setSystemTime(liveAt.getTime() - 86_400 * S);
    const refresh = vi.fn();
    const stop = startCountdown(liveAt.getTime(), () => {}, refresh);
    vi.advanceTimersByTime(86_400 * S);
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });
  it('stopped before zero: no re-read', () => {
    vi.setSystemTime(liveAt.getTime() - 3 * S);
    const refresh = vi.fn();
    startCountdown(liveAt.getTime(), () => {}, refresh)();
    vi.advanceTimersByTime(10 * S);
    expect(refresh).toHaveBeenCalledTimes(0);
  });
});
