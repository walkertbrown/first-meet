import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { meets } from '@/db/schema';
import { BusySubmit } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { PLANS, planLine, type Plan } from '@/lib/join';
import { ahead, joinPlace } from '@/lib/join-page';
import { PAY_WORDS, STEP } from '@/lib/join-words';
import { stripeTestMode } from '@/lib/stripe';
import '../../try.css';
import '../../platform.css';
import '../../join.css';

// Join, step 5 (plan 5.12): Stripe Checkout. A brand-new account never has a free entry (5.28 is for
// lifters after their last meet), so this page always pays.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your meet', robots: { index: false } };

export default async function PayPage({ searchParams }: { searchParams: Promise<{ cancelled?: string; e?: string }> }) {
  const { s, row, step } = await joinPlace();
  if (!s || !row || ahead('/join/pay', step)) redirect(step);
  const [meet] = await db().select().from(meets).where(eq(meets.id, s.m));
  if (!meet) redirect('/join');
  const q = await searchParams;
  return (
    <JoinShell eyebrow={STEP(5)}>
      <h1 className="page-title">{PAY_WORDS.title}</h1>
      {q.cancelled === '1' && <p className="join-cancelled" role="status">{PAY_WORDS.cancelled}</p>}
      {q.e && <p className="field-error" role="alert">{PAY_WORDS.failed}</p>}
      <form className="join-form" method="post" action="/api/join/pay">
        <fieldset className="choices" aria-label="Plan">
          {(Object.keys(PLANS) as Plan[]).map(p => (
            <label className="choice" key={p}>
              <input type="radio" name="plan" value={p} defaultChecked={p === 'block'} />
              <span className="choice-text"><span className="choice-label">{PLANS[p].label}</span><span className="choice-line">{planLine(p, meet.name)}</span></span>
            </label>
          ))}
        </fieldset>
        {stripeTestMode() && <p className="small" data-test="test-mode">{PAY_WORDS.testMode}</p>}
        <div className="try-actions"><BusySubmit rest={PAY_WORDS.pay} ing={PAY_WORDS.paying} /></div>
      </form>
    </JoinShell>
  );
}
