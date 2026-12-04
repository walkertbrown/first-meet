import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import { LiftIcon } from '@/components/chrome';
import { ProgressChart } from '@/components/progress-chart';
import { easternDay } from '@/lib/next-block';
import { becauseLine } from '@/lib/platform-view';
import { blockWeek } from '@/lib/program';
import { progressOf } from '@/lib/progress';
import { currentViewer } from '@/lib/roles';
import { loadTraining } from '@/lib/training';
import { PROGRESS_WORDS as W, moveIcon, moveName, weightWords } from '@/lib/training-words';

// Progress (plan 5.19).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Progress', robots: { index: false } };

const date = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

export default async function ProgressPage() {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const p = t.profile;
  const { lifts, total } = progressOf(p, t.history, t.judged);
  const week = t.lifter.blockStart ? blockWeek(t.lifter.blockStart, easternDay(new Date())) : 0;
  const home = p.division === 'home';
  const u = p.units;
  return (
    <AppFrame tab="progress" demo={t.lifter.isDemo}>
      <h1 className="page-title">{W.title}</h1>
      {t.history.length === 0 ? <p className="body-l">{W.empty}</p> : (
        <>
          <section className="stack-8" aria-labelledby="if-h">
            <p className="eyebrow" id="if-h">{W.ifEyebrow}</p>
            <p className="meet-total" data-test="if-total">{home ? W.homeTotal(total, u) : W.total(total, u)}</p>
            <p className="small">{W.ifSmall}</p>
          </section>
          {lifts.map(l => {
            const name = moveName(p.division, l.lift);
            const icon = moveIcon(p.division, l.lift);
            return (
              <section key={l.lift} className="card lift-card" aria-labelledby={`h-${l.lift}`}>
                <h2 className="strong" id={`h-${l.lift}`}>{icon && <LiftIcon name={icon} />}{name}</h2>
                <ProgressChart points={l.weights} unit={u} label={`${name}, working weight by week`} />
                {home && l.reps.length > 0 && (
                  <>
                    <p className="small">{`Reps at ${weightWords(l.plan.weight, u)}, from week 8`}</p>
                    <ProgressChart points={l.reps} unit="reps" label={`${name}, reps at ${weightWords(l.plan.weight, u)} by week`} />
                  </>
                )}
                <p className="small">
                  {l.best ? W.best(home ? `${weightWords(l.best.weight, u)} × ${l.best.reps}` : weightWords(l.best.weight, u), date(l.best.at)) : W.notYet}
                </p>
              </section>
            );
          })}
          {week >= 8 && (
            <section className="stack-16" aria-labelledby="op-h">
              <p className="eyebrow" id="op-h">{W.openersEyebrow}</p>
              {lifts.map(l => (
                <div key={l.lift} className="stack-8">
                  <p className="strong">{W.opener(moveName(p.division, l.lift), home ? `${weightWords(l.plan.weight, u)} × ${l.plan.opener}` : weightWords(l.plan.opener, u))}</p>
                  <p className="small because">{becauseLine(p.division, l.lift, { cap: l.plan.cap, judged: l.plan.capJudged, at: l.plan.capAt, weight: l.plan.weight, kind: null }, u)}</p>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </AppFrame>
  );
}
