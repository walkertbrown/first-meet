// POST /api/join/pay (5.12, step 5): a Stripe Checkout Session for her plan, with customer_email,
// client_reference_id = her unpaid row, and the price; then Stripe's page.
import { db, hasDb } from '@/db';
import { siteOrigin } from '@/lib/auth';
import { joinFrom, pendingRow, stepFor } from '@/lib/join';
import { seeOther } from '@/lib/join-http';
import { stripe } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const s = joinFrom(req);
  const row = await pendingRow(db(), s);
  const step = stepFor(s, row);
  if (step !== '/join/pay' || !row?.joinEmail) return seeOther(step);
  const form = await req.formData().catch(() => new FormData());
  const plan = form.get('plan') === 'season' ? 'season' : 'block';
  const api = stripe();
  if (!api) return seeOther('/join/pay?e=stripe');
  try {
    const c = await api.createCheckout({ plan, email: row.joinEmail, pendingId: row.id, origin: siteOrigin(req) });
    return seeOther(c.url);
  } catch (e) {
    console.log(JSON.stringify({ msg: 'stripe checkout failed', error: String(e) }));
    return seeOther('/join/pay?e=stripe');
  }
}

export const GET = () => seeOther('/join/pay');
