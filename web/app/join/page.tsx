import type { Metadata } from 'next';
import { db, hasDb } from '@/db';
import { DivisionPicker } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { offeredMeet, offerWords } from '@/lib/join';
import { joinState } from '@/lib/join-page';
import { DIVISION_WORDS, NEXT, STEP } from '@/lib/join-words';
import '../try.css';
import '../platform.css';
import '../join.css';

// Join, step 1 (plan 5.8): the meet she can join today, and her division.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Join', description: 'Twelve weeks of training, then a real meet from home.' };

export default async function JoinPage() {
  const offer = hasDb() ? await offeredMeet(db()) : null;
  const s = await joinState();
  if (!offer) {
    return (
      <JoinShell eyebrow={STEP(1)}>
        <h1 className="page-title">Pick your meet</h1>
        <p className="body-l">There’s no meet open to join right now. You can try lifts and watch meet night free.</p>
      </JoinShell>
    );
  }
  const w = offerWords(offer);
  return (
    <JoinShell eyebrow={STEP(1)}>
      <h1 className="page-title">Pick your meet</h1>
      <form className="join-form" method="post" action="/api/join/start">
        <fieldset className="choices" aria-label="Meet">
          <label className="choice">
            <input type="radio" name="meet" value={offer.meet.id} defaultChecked />
            <span className="choice-text"><span className="choice-label">{w.label}</span><span className="choice-line">{w.line}</span></span>
          </label>
        </fieldset>
        {w.small && <p className="small">{w.small}</p>}
        <h2 className="page-title">{DIVISION_WORDS.title}</h2>
        <p className="body">{DIVISION_WORDS.body}</p>
        <DivisionPicker initial={s?.d ?? 'barbell'} />
        <div className="try-actions"><button className="btn" type="submit">{NEXT}</button></div>
      </form>
    </JoinShell>
  );
}
