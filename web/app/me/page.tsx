import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import { JumpStepper } from '@/components/jump-stepper';
import { easternDay } from '@/lib/next-block';
import { blockWeek } from '@/lib/program';
import { currentViewer } from '@/lib/roles';
import { loadTraining } from '@/lib/training';
import { ME_WORDS as W } from '@/lib/training-words';

// Me. Phase 7 has her card and, for a demo lifter, "Jump to week <n>" (look 5.14a); the settings
// (5.32) come in phase 8.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Me', robots: { index: false } };

export default async function MePage() {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const l = t.lifter;
  const week = l.blockStart ? Math.max(1, Math.min(12, blockWeek(l.blockStart, easternDay(new Date())))) : 1;
  return (
    <AppFrame tab="me" demo={l.isDemo}>
      <div className="head">
        <h1 className="page-title">{W.title}</h1>
        <p className="body-l">{l.cardName} · {l.division === 'home' ? 'Home' : 'Barbell'}</p>
      </div>
      {l.isDemo && (
        <section className="card stack-8" aria-labelledby="jump-h">
          <p className="eyebrow" id="jump-h">{W.jumpEyebrow}</p>
          <JumpStepper start={Math.min(12, week + 1)} />
          <p className="small">{W.jumpHelp}</p>
        </section>
      )}
    </AppFrame>
  );
}
