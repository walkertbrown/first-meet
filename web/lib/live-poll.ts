// How often /live re-reads itself (plan 5.6; Buildnanafest, Dec 3, 7:48 AM, approved 7:55 AM): every 10 s from an hour
// before the platform opens until the live ends, every 5 minutes otherwise; never while the tab is hidden, and once
// when it's shown again. An open tab re-reading every 10 s sent about 60 MB a day per site on Render's metered bandwidth.
// Plain code with no React, so the unit tests drive it with fake timers and a stand-in document.

export const LIVE_FAST_MS = 10_000;
export const LIVE_SLOW_MS = 5 * 60_000;
export const LIVE_LEAD_MS = 60 * 60_000;

/** The 10 s window in epoch ms; `from` null means it never starts, `until` null means it never ends. */
export type PollWindow = { from: number | null; until: number | null };

type Times = { opensAt: Date | null; liveAt: Date | null; streamStartedAt: Date | null; liveMinutes: number };

/** From an hour before the platform opens (the live's start if no opening is set) to the live's end. */
export function pollWindow(m: Times): PollWindow {
  const start = m.opensAt ?? m.liveAt;
  const from = m.streamStartedAt ?? m.liveAt;
  return { from: start ? start.getTime() - LIVE_LEAD_MS : null, until: from ? from.getTime() + m.liveMinutes * 60_000 : null };
}

export function livePollMs(w: PollWindow, now: number): number {
  return w.from !== null && now >= w.from && (w.until === null || now < w.until) ? LIVE_FAST_MS : LIVE_SLOW_MS;
}

/** The wait to the next re-read: the interval, cut short so the page re-reads right at either edge of the window. */
export function nextPollMs(w: PollWindow, now: number): number {
  const edges = [w.from, w.until].filter((e): e is number => e !== null && e > now).map(e => e - now);
  return Math.min(livePollMs(w, now), ...edges);
}

type Doc = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/** Starts the re-reads; returns the stop. `refresh` is the router's. */
export function startLivePoll(w: PollWindow, refresh: () => void, doc: Doc = document, now: () => number = Date.now): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (doc.visibilityState === 'visible') refresh(); schedule(); }, nextPollMs(w, now()));
  };
  const shown = () => { if (doc.visibilityState === 'visible') { refresh(); schedule(); } };
  doc.addEventListener('visibilitychange', shown);
  schedule();
  return () => { clearTimeout(timer); doc.removeEventListener('visibilitychange', shown); };
}

/**
 * The countdown's clock: `tick` every second with the time, and a re-read the moment it reaches zero, hidden or not
 * (5.6; NerdCider, Dec 3; approved 7:51 AM), so the stream takes the countdown's place without waiting. Returns the stop.
 */
export function startCountdown(target: number, tick: (now: number) => void, refresh: () => void, now: () => number = Date.now): () => void {
  tick(now());
  const id = setInterval(() => {
    const n = now();
    tick(n);
    if (n >= target) { clearInterval(id); refresh(); }
  }, 1000);
  return () => clearInterval(id);
}
