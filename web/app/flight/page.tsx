import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import '../platform.css';
import '../corner.css';
import '../training.css';
import '../flight.css';
import { FlightList } from '@/components/flight-list';
import { CHEERS } from '@/lib/cheer-words';
import { FLIGHT_WORDS as W, flightPage, startedWords } from '@/lib/flight';
import { meetWeekPlace } from '@/lib/meet-week';
import { easternDay } from '@/lib/next-block';
import { currentViewer } from '@/lib/roles';
import { loadTraining, meetOf, meetWeekend, todayPlace } from '@/lib/training';
import { DONE_WORDS } from '@/lib/training-words';

// Flight (plan 5.21). No messages, no profiles, no photos.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Flight', robots: { index: false } };

export default async function FlightPageRoute() {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const l = t.lifter;
  if (!l.blockStart) redirect(l.isDemo ? '/platform' : '/join');
  const now = new Date();
  const today = easternDay(now);
  const place = todayPlace(t, now);
  const week = place.kind === 'session' || place.kind === 'rest' ? place.week : 12;
  const meet = await meetOf(db(), l);
  const end = meetWeekend(l, meet);
  const weekend = !!end && today >= end.opens && today <= end.closes;
  const meetWeek = !weekend && (await meetWeekPlace(db(), l, now)).kind === 'week';
  const f = await flightPage(db(), l, week, { weekend, meetWeek }, now);
  const others = f.mates.filter(m => !m.you);

  return (
    <AppFrame tab="flight" demo={l.isDemo}>
      <div className="head">
        <h1 className="page-title">{W.title(f.number)}</h1>
        {f.started && <p className="body-l">{W.body(f.mates.length, f.division, startedWords(f.started))}</p>}
      </div>

      {meetWeek && (
        <section className="card stack-8" aria-labelledby="ft-h">
          <h2 className="eyebrow" id="ft-h">{W.flightTimeEyebrow}</h2>
          <Link className="link" href="/meet-week#flight-time">{W.flightTimeLink}</Link>
        </section>
      )}

      {others.length === 0
        ? <p className="body-l" data-test="flight-empty">{W.empty(f.number)}</p>
        : <FlightList mates={f.mates} cardName={l.cardName} division={f.division} />}

      {f.cheers.length > 0 && (
        <section className="stack-8" aria-labelledby="cfy-h">
          <h2 className="eyebrow" id="cfy-h">{W.cheersEyebrow}</h2>
          <ul className="cheers-list" data-test="cheers-for-you">
            {f.cheers.map(c => <li key={c.id}>{DONE_WORDS.cheered(c.name, CHEERS[c.kind])}</li>)}
          </ul>
        </section>
      )}
    </AppFrame>
  );
}
