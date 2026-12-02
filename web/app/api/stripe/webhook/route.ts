// POST /api/stripe/webhook (5.13, piece 15): Stripe's checkout.session.completed, checked against
// STRIPE_WEBHOOK_SECRET. Activation happens once per Checkout Session, so a replay changes nothing.
import { db, hasDb } from '@/db';
import { siteOrigin } from '@/lib/auth';
import { completeCheckout } from '@/lib/checkout';
import { stripe, verifyWebhook, type CheckoutSession } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

const HANDLED = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

export async function POST(req: Request) {
  const payload = await req.text();
  if (!verifyWebhook(payload, req.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) return new Response('bad signature', { status: 400 });
  if (!hasDb()) return new Response('no database', { status: 503 });
  let event: { type?: string; data?: { object?: CheckoutSession } };
  try { event = JSON.parse(payload); } catch { return new Response('bad json', { status: 400 }); }
  if (!event.type || !HANDLED.has(event.type) || !event.data?.object) return Response.json({ ok: true, ignored: true });
  const a = await completeCheckout(db(), stripe(), event.data.object, siteOrigin(req));
  return Response.json({ ok: true, activated: !!a });
}
