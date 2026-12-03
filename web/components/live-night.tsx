'use client';
// Meet night, live (plan 5.6, 5.29): the countdown, the board with its filters and search, and the
// poll that keeps the page live (anyone can watch, signed in or not, so it re-reads every 10 s).
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AGE_GROUPS, BOARD_EMPTY, boardRows, shownRows, type BoardLifter, type Division } from '@/lib/board';
import { boardEmpty, liveIn, liveWhen, noStreamYet, yourTimeRooms } from '@/lib/live-page';
import { splitNight } from '@/lib/own-time';
import { Board } from './board';

export const LIVE_POLL_MS = 10_000;

/** Re-reads the page every 10 s while it's on screen, and once when it comes back. */
export function LivePoll({ ms = LIVE_POLL_MS }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, ms);
    const back = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [router, ms]);
  return null;
}

/**
 * "Soo is live in 88 days" more than 24 hours out, not ticking; inside the last 24 hours "Soo is live in <h:mm:ss>",
 * ticking, switching over without a reload (5.6; LookieBot, Dec 2, 1:32 AM). At zero the page re-reads and the stream
 * takes its place. `now` is the server's clock, so the first paint already says it.
 */
export function LiveCountdown({ at, now: serverNow }: { at: string; now: string }) {
  const router = useRouter();
  const target = useMemo(() => new Date(at).getTime(), [at]);
  const [now, setNow] = useState(() => new Date(serverNow).getTime());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= target) { clearInterval(id); router.refresh(); }
    }, 1000);
    return () => clearInterval(id);
  }, [target, router]);
  const t = liveIn(target - now);
  return <h1 className="page-title">Soo is live in <span className={t.ticking ? 'num live-clock' : 'num'}>{t.text}</span></h1>;
}

/** Her device's time zone, once the page is in the browser (null on the server and the first paint). */
function useZone(): string | null {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => { try { setZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? null); } catch { /* the Eastern · Pacific form stays */ } }, []);
  return zone;
}

/** A midnight bracket and the "." after it as one inline-block, so it breaks only when it's wider than the line. */
function nightBlock(s: string) {
  const parts = splitNight(s);
  return parts ? <>{parts[0]}<span className="live-night">{parts[1]}</span>{parts[2]}</> : s;
}

/**
 * A /live time in her own zone (5.6): rendered first as "8 pm Eastern · 5 pm Pacific", then, outside Eastern and
 * Pacific, swapped in place for "8 pm Eastern (7 pm your time)".
 */
export function LiveTime({ kind, at, now, className }: { kind: 'when' | 'stream' | 'empty'; at: string | null; now: string; className: string }) {
  const zone = useZone();
  const d = at ? new Date(at) : null, n = new Date(now);
  const text = kind === 'when' ? liveWhen(d!, n, zone) : kind === 'stream' ? noStreamYet(d, zone) : boardEmpty(d, n, zone);
  // the room the longest "your time" can take, stacked under the words and hidden, so the swap never moves the page
  const plain = kind === 'when' ? liveWhen(d!, n) : kind === 'stream' ? noStreamYet(d) : boardEmpty(d, n);
  const rooms = (d ? yourTimeRooms(d) : []).map(r => plain
    .replace(/ Eastern( · | \()\d{1,2}(:\d{2})?[ \u00a0][ap]m[ \u00a0]Pacific\)?/, ` Eastern ${r}`)
    .replace(/ Eastern\.$/, ` Eastern ${r}.`));
  return (
    <p className={`${className} live-time`}>
      <span>{nightBlock(text)}</span>
      {rooms.map(r => <span key={r} className="live-time-room" aria-hidden="true">{nightBlock(r)}</span>)}
    </p>
  );
}

const AGES = [null, ...AGE_GROUPS] as const;

/** The board (5.6, look 5.11): Barbell or Home, an age group, and "Find a lifter". Her row marked. */
export function LiveBoard({ lifters, meId, start = 'barbell', empty = BOARD_EMPTY, notes, heading = 'THE BOARD' }: {
  lifters: BoardLifter[]; meId?: string | null; start?: Division; empty?: React.ReactNode; notes?: Record<string, string>; heading?: string;
}) {
  const [division, setDivision] = useState<Division>(start);
  const [age, setAge] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const all = useMemo(() => boardRows(lifters, division), [lifters, division]);
  const rows = useMemo(() => shownRows(all, age, q), [all, age, q]);
  const anyone = lifters.some(l => boardRows([l], l.division).length);
  return (
    <section className="live-board" aria-labelledby="live-board-h">
      <h2 className="eyebrow" id="live-board-h">{heading}</h2>
      <div className="live-filters">
        <fieldset className="segments">
          <legend>Division</legend>
          {(['barbell', 'home'] as const).map(d => (
            <label key={d}><input type="radio" name="live-division" checked={division === d} onChange={() => setDivision(d)} />{d === 'home' ? 'Home' : 'Barbell'}</label>
          ))}
        </fieldset>
        <fieldset className="segments live-ages">
          <legend>Age group</legend>
          {AGES.map(g => (
            <label key={g ?? 'all'}><input type="radio" name="live-age" checked={age === g} onChange={() => setAge(g)} />{g ?? 'All ages'}</label>
          ))}
        </fieldset>
        <label className="live-find">
          <span className="sr">Find a lifter</span>
          <input type="search" placeholder="Find a lifter" value={q} onChange={e => setQ(e.currentTarget.value)} autoComplete="off" />
        </label>
      </div>
      {!anyone ? (typeof empty === 'string' ? <p className="body board-empty">{empty}</p> : empty)
        : rows.length ? <Board rows={rows} division={division} meId={meId} notes={notes} caption={`Meet board, ${division === 'home' ? 'Home' : 'Barbell'}${age ? `, ${age}` : ''}`} />
        : <p className="body board-empty">{q.trim() ? `No lifter called “${q.trim()}” here.` : 'No totals here yet.'}</p>}
    </section>
  );
}
