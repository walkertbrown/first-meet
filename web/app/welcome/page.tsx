import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { CopyCornerLink } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { longDayWords, meetWeekendWords, welcomeData } from '@/lib/join';
import { WELCOME_WORDS } from '@/lib/join-words';
import { currentViewer } from '@/lib/roles';
import '../try.css';
import '../platform.css';
import '../join.css';

// Welcome (plan 5.14). Stripe's return (?session_id) goes through /api/join/done first, which checks the
// Checkout Session, signs her in and comes back here.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Welcome', robots: { index: false } };

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const sid = (await searchParams).session_id;
  if (sid) redirect(`/api/join/done?session_id=${encodeURIComponent(sid)}`);
  if (!hasDb()) redirect('/');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  if (v.isDemo) redirect('/demo');
  const w = await welcomeData(db(), v.id);
  if (!w || !w.meet || !w.flight) redirect('/join');
  const { lifter, meet, flight, mates } = w;
  const weekend = meet.opensAt && meet.closesAt ? meetWeekendWords(meet.opensAt, meet.closesAt) : '';
  return (
    <JoinShell eyebrow={WELCOME_WORDS.eyebrow(meet.name)}>
      <h1 className="page-title">{WELCOME_WORDS.title(lifter.cardName)}</h1>
      <p className="body-l">{WELCOME_WORDS.body(weekend, longDayWords(w.firstSession))}</p>
      {w.alreadyIn && <p className="body-l" data-test="refunded">{WELCOME_WORDS.refunded}</p>}
      <section className="welcome-block" aria-labelledby="your-flight">
        <h2 className="eyebrow" id="your-flight">{WELCOME_WORDS.flight(flight.number)}</h2>
        <ul className="flight-list">
          {mates.map(m => (
            <li key={m.id}><span className="initial" aria-hidden="true">{m.firstName.slice(0, 1).toUpperCase()}</span>{m.firstName}<span className="small">{m.ageGroup}</span></li>
          ))}
        </ul>
        <p className="small">{mates.length <= 1 ? WELCOME_WORDS.first(flight.number) : WELCOME_WORDS.flightSmall}</p>
      </section>
      <section className="welcome-block">
        <p className="body">{WELCOME_WORDS.corner}</p>
        {lifter.cornerToken && <CopyCornerLink token={lifter.cornerToken} />}
      </section>
      <div className="try-actions"><Link className="btn" href="/today">{w.sessionToday ? WELCOME_WORDS.start : WELCOME_WORDS.week}</Link></div>
    </JoinShell>
  );
}
