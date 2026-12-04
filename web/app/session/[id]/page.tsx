import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { SessionRunner, type Logged } from '@/components/session-runner';
import { DemoStrip } from '@/components/demo-strip';
import { currentViewer } from '@/lib/roles';
import { loadTraining, planFor } from '@/lib/training';
import { contentKey, howTo, moveIcon, moveName } from '@/lib/training-words';
import { finderStart } from '@/lib/program';
import { pressesBell } from '@/lib/meet';
import '../../try.css';
import '../../training.css';

// A session (plan 5.16): the warm-up, one screen per movement, then "Anything hurt?".
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Session', robots: { index: false } };

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ warm?: string }> }) {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const { id } = await params;
  const row = t.rows.find(r => r.id === id);
  if (!row) notFound();
  if (row.doneAt) redirect(`/session/${id}/done`);
  const plan = planFor(t, row);
  if (!plan) redirect('/today');
  const p = t.profile;
  const logged: Logged[] = (t.setsBySession.get(id) ?? []).map(s => ({ movement: s.movement, setNo: s.setNo, kind: s.kind, weight: s.weight, repsDone: s.repsDone, feel: s.feel }));
  const judgedAlready = t.judged.filter(j => row.startedAt && j.at >= row.startedAt).length > 0;
  const allWhiteYet = Object.fromEntries((['squat', 'bench', 'deadlift'] as const).map(l => [l, t.judged.some(j => j.movement === l && j.allWhite)]));
  const moves = plan.moves.map(m => ({
    ...m,
    name: moveName(p.division, m.movement),
    icon: moveIcon(p.division, m.movement),
    key: contentKey(p.division, m.movement),
    howto: howTo(p.division, m.movement, m.movement === 'overhead_press' && pressesBell(p.owned)),
    howtoKey: contentKey(p.division, m.movement),
    barRetryAt: m.barRetry ? finderStart(p, 'deadlift') : null, // the dumbbell deadlift has lift null (3ad5be0 fail 1)
  }));
  return (
    <>
    {/* look 5.14a: the full-width 32 px band at the very top, outside the column, as AppFrame does (LookieBot, 3ad5be0) */}
    {t.lifter.isDemo && <DemoStrip />}
    <main className="app-main sess-main">
      <SessionRunner
        id={id} profile={p} week={plan.week} day={plan.day} judged={plan.judged} moves={moves} logged={logged}
        warmedUp={(await searchParams).warm === 'done'} filmDone={judgedAlready || row.skippedFilm} allWhiteYet={allWhiteYet} demo={t.lifter.isDemo} voicePack={process.env.VOICE_PACK || 'team'}
      />
    </main>
    </>
  );
}
