import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import { PrefsSync } from '@/components/prefs-sync';
import { LiftIcon } from '@/components/chrome';
import { longDayWords } from '@/lib/join';
import { easternDay } from '@/lib/next-block';
import { COMING_SOON, todayRecipe } from '@/lib/recipes';
import { currentViewer } from '@/lib/roles';
import { PAY_WORDS } from '@/lib/join-words';
import { stripeTestMode } from '@/lib/stripe';
import { nextBlockFor } from '@/lib/next-block-join';
import { platformView } from '@/lib/platform-view';
import { flightWeek, loadTraining, meetOf, meetWeekend, todayPlace } from '@/lib/training';
import { TODAY_WORDS as W, SESSION_WORDS, moveIcon, moveName, setsLine } from '@/lib/training-words';

// Today (plan 5.15): today's session or a rest day, then the meet countdown, her flight's week and
// this week's recipe.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Today', robots: { index: false } };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  if (!t.lifter.blockStart) redirect(t.lifter.isDemo ? '/platform' : '/join');
  const now = new Date();
  const today = easternDay(now);
  const place = todayPlace(t, now);
  const meet = await meetOf(db(), t.lifter);
  const weekend = meetWeekend(t.lifter, meet);
  const inWeekend = !!weekend && today >= weekend.opens && today <= weekend.closes;
  // 5.32: from the Monday after her meet (a demo lifter: once her demo meet is done), the next block's card
  const demoDone = t.lifter.isDemo && !!meet && (place.kind === 'after' || place.kind === 'meet_week' || inWeekend)
    && (await platformView(db(), t.lifter, meet, now)).kind === 'done';
  const next = place.kind === 'after' || demoDone ? await nextBlockFor(db(), t.lifter, now, demoDone) : null;
  if (next) return (
    <AppFrame tab="today" demo={t.lifter.isDemo}>
      <PrefsSync prefs={{ motion: t.lifter.motion, theme: t.lifter.theme, sound: t.lifter.sound }} />
      <section className="stack-16" aria-labelledby="next-title" data-test="next-block">
        <div className="head">
          <h1 className="page-title" id="next-title">{next.title}</h1>
          <p className="body-l">{next.body}</p>
        </div>
        {next.how === 'demo'
          ? <div className="primary-zone"><Link className="btn" href="/join">{next.primary}</Link></div>
          : <form method="post" action="/api/next-block" className="primary-zone"><button className="btn" type="submit">{next.primary}</button></form>}
        {next.how === 'pay' && stripeTestMode() && <p className="small" data-test="test-mode">{PAY_WORDS.testMode}</p>}
        {e === 'stripe' && <p className="field-error" role="alert">{PAY_WORDS.failed}</p>}
      </section>
    </AppFrame>
  );
  if (place.kind === 'after' || inWeekend) redirect('/platform');
  const week = place.kind === 'session' || place.kind === 'rest' ? place.week : 12;
  const flight = await flightWeek(db(), t.lifter, week, now);
  const todays = todayRecipe(Math.max(1, Math.min(12, week)));
  const recipe = todays?.recipe;
  const p = t.profile;

  return (
    <AppFrame tab="today" demo={t.lifter.isDemo}>
      <PrefsSync prefs={{ motion: t.lifter.motion, theme: t.lifter.theme, sound: t.lifter.sound }} />
      {place.kind === 'session' && (() => {
        const mains = place.plan.moves.filter(m => m.lift || m.movement.includes('squat') || m.movement.includes('press') || m.movement.includes('deadlift'));
        return (
          <section className="stack-16" aria-labelledby="today-title">
            <div className="head">
              <p className="eyebrow">{W.eyebrow(place.week, place.day)}</p>
              <h1 className="page-title" id="today-title">{W.title(mains.slice(0, place.plan.week >= 12 ? mains.length : 2).map(m => moveName(p.division, m.movement)))}</h1>
              <p className="body-l">{W.minutes(place.plan.minutes)}</p>
            </div>
            <ul className="moves" data-test="today-moves">
              {place.plan.moves.map(m => {
                const icon = moveIcon(p.division, m.movement);
                return (
                  <li key={m.movement} className="move-row">
                    <span className="icon-slot">{icon && <LiftIcon name={icon} />}</span>
                    <span className="stack-8" style={{ gap: 2 }}>
                      <span className="strong">{moveName(p.division, m.movement)}</span>
                      <span className="small set-line">{setsLine(p, m)}</span>
                      {m.because && <span className="small because">{SESSION_WORDS.because[m.because]}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <form method="post" action="/api/training/start" className="primary-zone">
              <button className="btn" type="submit">{place.open ? W.resume : W.start}</button>
            </form>
          </section>
        );
      })()}
      {place.kind === 'rest' && (
        <section className="head">
          <h1 className="page-title">{W.restTitle}</h1>
          <p className="body-l">{place.next ? W.rest(daysBetween(today, place.next.on) === 1 ? 'tomorrow' : longDayWords(place.next.on)) : W.restLast}</p>
          {place.doneToday && <p><Link className="link" href={`/session/${place.doneToday.id}/done`}>See today’s session</Link></p>}
        </section>
      )}
      {place.kind === 'before' && (
        <section className="head">
          <h1 className="page-title">{W.beforeTitle}</h1>
          <p className="body-l">{W.before(longDayWords(place.startsOn))}</p>
        </section>
      )}
      {place.kind === 'meet_week' && (
        <section className="stack-16">
          <h1 className="page-title">{W.meetWeekTitle}</h1>
          <Link className="card body-l" href="/meet-week">{W.meetWeekCard}</Link>
        </section>
      )}

      {weekend && (
        <section className="card countdown" aria-label="Meet weekend">
          <p className="eyebrow">{W.countdownEyebrow}</p>
          <p className="weight-m num">{W.days(Math.max(0, daysBetween(today, weekend.opens)))}</p>
          <p className="small">{weekendWords(weekend.opens, weekend.closes)}</p>
        </section>
      )}

      {flight.length > 0 && (
        <section className="card fstrip" aria-labelledby="fl">
          <h2 className="eyebrow" id="fl">{W.flight}</h2>
          <ul>
            {flight.map(f => (
              <li key={f.id}>
                <span className={f.you ? 'you' : undefined}>{f.name}{f.you ? ' (you)' : ''}</span>
                <span className="dots" role="img" aria-label={`${f.done.filter(Boolean).length} of 3 sessions done`}>
                  {f.done.map((d, i) => <span key={i} className={d ? 'dot on' : 'dot'} />)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recipe && (
        <section className="card recipe-mini" aria-label="This week’s recipe">
          <p className="eyebrow">{`WEEK ${recipe.week} RECIPE`}</p>
          <p className="strong">{recipe.dish}</p>
          {recipe.hangul && <p className="hangul small" lang="ko">{recipe.hangul}</p>}
          <p className="small">{W.recipeProtein(recipe.protein_g)}</p>
          <Link className="link" href={`/recipes/${recipe.week}`}>{W.openRecipe}</Link>
          {todays?.comingSoon && <p className="small">{COMING_SOON.under}</p>}
        </section>
      )}
    </AppFrame>
  );
}

/** "Feb 26–27" */
function weekendWords(a: string, b: string) {
  const md = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).split(' ');
  const [ma, da] = md(a), [mb, dbb] = md(b);
  return ma === mb ? `${ma} ${da}–${dbb}` : `${ma} ${da}–${mb} ${dbb}`;
}
