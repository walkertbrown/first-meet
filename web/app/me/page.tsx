import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import { Footer } from '@/components/chrome';
import { JumpStepper } from '@/components/jump-stepper';
import { MeSettings } from '@/components/me-settings';
import { PrefsSync } from '@/components/prefs-sync';
import '../platform.css';
import '../join.css';
import '../try.css';
import '../meet-week.css';
import '../me.css';
import { BAR_WEIGHTS, HOME_WEIGHTS, barWords } from '@/lib/join';
import { easternDay } from '@/lib/next-block';
import { blockWeek } from '@/lib/program';
import { currentViewer } from '@/lib/roles';
import { canSwitchDivision, hasLoggedSets } from '@/lib/settings';
import { loadTraining } from '@/lib/training';
import { ME_WORDS } from '@/lib/training-words';

// Me / Settings (plan 5.22). The page title is her card name. A demo lifter also gets
// "Jump to week <n>" (look 5.14a).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Me', robots: { index: false } };

export default async function MePage() {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const l = t.lifter;
  const now = new Date();
  const week = l.blockStart ? Math.max(1, Math.min(12, blockWeek(l.blockStart, easternDay(now)))) : 1;
  return (
    <AppFrame tab="me" demo={l.isDemo}>
      <PrefsSync prefs={{ motion: l.motion, theme: l.theme, sound: l.sound }} />
      <div className="head">
        <h1 className="page-title">{l.cardName}</h1>
      </div>
      <MeSettings
        card={{ card_name: l.cardName, say_it: l.sayIt, hometown: l.hometown, why_line: l.whyLine }}
        division={l.division} canSwitch={canSwitchDivision(l, now)}
        units={l.units} unitsLocked={await hasLoggedSets(db(), l.id)}
        barWeight={l.barWeight} barOptions={BAR_WEIGHTS.map(w => [w, barWords(w)])}
        homeWeights={(l.homeWeights ?? []).map(w => `${w.weight}:${w.kind}`)} homeList={HOME_WEIGHTS}
        sessionDays={l.sessionDays}
        sound={l.sound} motion={l.motion} theme={l.theme} reminders={l.reminders}
        clipVisibility={l.clipVisibility} cornerToken={l.cornerToken}
      />
      {l.isDemo && (
        <section className="card stack-8" aria-labelledby="jump-h">
          <p className="eyebrow" id="jump-h">{ME_WORDS.jumpEyebrow}</p>
          <JumpStepper start={Math.min(12, week + 1)} />
          <p className="small">{ME_WORDS.jumpHelp}</p>
        </section>
      )}
      <Footer />
    </AppFrame>
  );
}
