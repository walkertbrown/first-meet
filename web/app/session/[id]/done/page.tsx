import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { db, hasDb } from '@/db';
import { AppFrame } from '@/components/app-frame';
import { RefreshEvery } from '@/components/refresh-every';
import { CHEERS } from '@/lib/cheer-words';
import { currentViewer } from '@/lib/roles';
import { loadTraining, planFor, sessionCheers } from '@/lib/training';
import { DONE_WORDS as W, moveName, weightWords } from '@/lib/training-words';

// Session done (plan 5.18).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Session done', robots: { index: false } };

export default async function SessionDonePage({ params }: { params: Promise<{ id: string }> }) {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/signin');
  const t = await loadTraining(db(), v.id);
  if (!t) redirect('/signin');
  const { id } = await params;
  const row = t.rows.find(r => r.id === id);
  if (!row) notFound();
  if (!row.doneAt) redirect(`/session/${id}`);
  const p = t.profile;
  const sets = (t.setsBySession.get(id) ?? []).filter(s => s.kind !== 'too_heavy');
  // item 9: the session's own order (the plan's moves), then anything else she did (the bar retry)
  const planned = planFor(t, row)?.moves.map(m => m.movement) ?? [];
  const rank = (mv: string) => (planned.includes(mv) ? planned.indexOf(mv) : planned.length);
  const order = [...new Set(sets.map(s => s.movement))].sort((a, b) => rank(a) - rank(b));
  const doneAt = row.doneAt;
  const judged = t.judged.filter(j => j.at >= (row.startedAt ?? doneAt) && j.at.getTime() <= doneAt.getTime() + 86_400_000);
  const cheers = await sessionCheers(db(), t.lifter, row);
  const first = t.lifter.cardName.trim().split(/\s+/)[0];
  const lines = order.map(mv => {
    const ss = sets.filter(s => s.movement === mv && s.kind !== 'workup');
    const reps = ss.map(s => s.repsDone ?? 0);
    const same = reps.every(r => r === reps[0]);
    const top = Math.max(...ss.map(s => s.weight ?? 0));
    const w = top > 0 ? ` · ${weightWords(top, p.units)}` : '';
    return { mv, text: `${moveName(p.division, mv)} · ${ss.length} × ${same ? reps[0] : reps.join(', ')}${w}`, judged: judged.find(j => j.movement === mv) };
  });
  return (
    <AppFrame tab="today" demo={t.lifter.isDemo}>
      <RefreshEvery seconds={t.lifter.isDemo ? 5 : 20} />
      <div className="head">
        <p className="eyebrow">{W.eyebrow}</p>
        <h1 className="page-title">{W.title(first)}</h1>
      </div>
      <ul className="lifted" aria-label="What you lifted">
        {lines.map(l => (
          <li key={l.mv}>
            <span>{l.text}</span>
            {l.judged && p.division === 'barbell' && (l.mv === 'bench' || l.mv === 'floor_press') ? (
              // item 8, look 5.14c §2's small marks: a judged bench is called on "back up", never lamps (3.4b)
              <span className="mini-marks" role="img" aria-label={W.marksLabel(l.judged.lights.filter(x => x.call === 'white').length, l.judged.lights.length)}>
                {l.judged.lights.map((x, i) => <span key={i} className={`mini-mark${x.call === 'white' ? ' up' : ''}`} />)}
              </span>
            ) : l.judged && (
              <span className="mini-lamps" role="img" aria-label={`${l.judged.lights.filter(x => x.call === 'white').length} of ${l.judged.lights.length} reps with white lights`}>
                {l.judged.lights.map((x, i) => <span key={i} className={`mini-lamp${x.call === 'white' ? ' white' : x.call === 'red' ? ' red' : ' ring'}`} />)}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="body-l">{W.body}</p>
      <section className="stack-8" aria-live="polite">
        {cheers.length > 0 && <h2 className="eyebrow">{W.cheers}</h2>}
        {cheers.length > 0 && (
          <ul className="stack-8" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {cheers.map(c => <li key={c.id}>{W.cheered(c.name, CHEERS[c.kind])}</li>)}
          </ul>
        )}
      </section>
      <div className="primary-zone"><Link className="btn" href="/today">{W.back}</Link></div>
    </AppFrame>
  );
}
