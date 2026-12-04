// GET /api/join/done?session_id (5.13, "After paying"): /welcome sends Stripe's return here. The Checkout
// Session is read from Stripe; if it's paid and it's the unpaid row in this browser's join cookie, she's
// activated (once: the webhook may have done it already) and signed in, then Welcome.
import { db, hasDb } from '@/db';
import { siteOrigin } from '@/lib/auth';
import { completeCheckout } from '@/lib/checkout';
import { joinFrom } from '@/lib/join';
import { clearJoinCookie, seeOther } from '@/lib/join-http';
import { cookieHeader, encodeSession, sessionFrom } from '@/lib/session';
import { stripe } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const id = new URL(req.url).searchParams.get('session_id') ?? '';
  const api = stripe();
  const s = joinFrom(req);
  const cs = api && id ? await api.getCheckout(id) : null;
  const mine = !!cs && !!s?.p && (cs.client_reference_id ?? cs.metadata?.pending_id) === s.p;
  if (!cs || !mine) return seeOther(sessionFrom(req) ? '/welcome' : '/signin');
  if (cs.payment_status !== 'paid') return seeOther('/join/pay?e=unpaid');
  const a = await completeCheckout(db(), api, cs, siteOrigin(req));
  if (!a) return seeOther('/join');
  const sess = encodeSession(a.lifterId, 'lifter');
  return seeOther('/welcome', [cookieHeader(sess.value, sess.maxAge), clearJoinCookie()]);
}
