// A paid Checkout Session, end to end (5.12–5.13, piece 15): activate once, email her sign-in link
// once (the welcome email), and refund when she was already in. The webhook and /welcome both come here.
import type { Db } from '@/db';
import { lifters } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { queueSigninEmail } from '@/lib/auth';
import { activateCheckout, recordRefund, type Activation, type Plan } from '@/lib/join';
import type { CheckoutSession, StripeApi } from '@/lib/stripe';

export async function completeCheckout(db: Db, api: StripeApi | null, cs: CheckoutSession, origin: string, now = new Date()): Promise<Activation | null> {
  if (cs.payment_status !== 'paid') return null;
  const pendingId = cs.client_reference_id ?? cs.metadata?.pending_id;
  const plan = cs.metadata?.plan as Plan | undefined;
  if (!pendingId || (plan !== 'block' && plan !== 'season')) return null;
  const a = await activateCheckout(db, { sessionId: cs.id, pendingId, plan, paymentIntent: cs.payment_intent }, async (tx, lifterId) => {
    const [l] = await tx.select({ email: lifters.email }).from(lifters).where(eq(lifters.id, lifterId));
    if (l?.email) await queueSigninEmail(tx, lifterId, l.email, origin, now);
  }, now);
  if (a?.alreadyIn && !a.refundedAt && a.paymentIntent && api) {
    const r = await api.refund({ paymentIntent: a.paymentIntent, sessionId: cs.id });
    await recordRefund(db, cs.id, r, now);
    if (r.ok) return { ...a, refundedAt: now };
  }
  return a;
}
