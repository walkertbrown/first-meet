'use client';
// 5.24 before the window: "The platform opens in <d h m>", and "Friday at 6 am Eastern (<local time>)."
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keep, midnight } from '@/lib/own-time';

const lower = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ').replace(':00', '').replace(' AM', ' am').replace(' PM', ' pm');
const dayOf = (d: Date, zone?: string) => d.toLocaleDateString('en-US', { weekday: 'long', ...(zone ? { timeZone: zone } : {}) });
const timeOf = (d: Date, zone?: string) => lower(d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) }));

/**
 * 5.24's Body before the window: "Friday at 6 am Eastern (Saturday at 11 pm)", or "(midnight Friday night)" at her 00:00.
 * Day and time are read separately: a weekday-and-time `toLocaleString` has no comma to split on ("Friday 6:00 AM"),
 * which once gave "at undefined" (NerdCider's check of adfc1b0). `local` undefined is her device's zone; null (before the page knows
 * her zone), or a zone that reads Eastern's day and hour, leaves the bracket out.
 */
export function opensLine(d: Date, local?: string | null): string {
  const et = `${dayOf(d, 'America/New_York')} at ${timeOf(d, 'America/New_York')} Eastern`;
  if (local === null || (dayOf(d, local) === dayOf(d, 'America/New_York') && timeOf(d, local) === timeOf(d, 'America/New_York'))) return `${et}.`;
  const mine = midnight(`${dayOf(d, local)} ${timeOf(d, local)}`, d, local);
  return `${et} ${keep(`(${mine.startsWith('midnight') ? mine : `${dayOf(d, local)} at ${timeOf(d, local)}`})`)}.`;
}

export function opensInText(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d ? `${d}d` : '', d || h ? `${h}h` : '', `${mm}m`].filter(Boolean).join(' ');
}

export function OpensIn({ at }: { at: string }) {
  const router = useRouter();
  const t = new Date(at).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const i = setInterval(() => { setNow(Date.now()); if (Date.now() >= t) router.refresh(); }, 15_000);
    return () => clearInterval(i);
  }, [t, router]);
  return (
    <>
      <h1 className="page-title">{`The platform opens in ${opensInText(t - (now ?? t))}`}</h1>
      <p className="body-l">{opensLine(new Date(at), now === null ? null : undefined)}</p>
    </>
  );
}
