// POST /api/next-block (plan 5.32): the next block card's button. A season pass or a free credit puts
// her in the next block now, weights carried over; otherwise Stripe Checkout for one block, which
// activateCheckout finishes. A demo lifter goes to /join, like anyone new.
import { db, hasDb } from '@/db';
import { siteOrigin } from '@/lib/auth';
import { markNextBlockCheckout, nextBlockFor, startNextBlock } from '@/lib/next-block-join';
import { stripe } from '@/lib/stripe';
import { seeOther, trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return seeOther('/signin');
  if (l.isDemo) return seeOther('/join');
  const next = await nextBlockFor(db(), l);
  if (!next) return seeOther('/today');
  if (next.how === 'season' || next.how === 'credit') {
    await startNextBlock(db(), l, next.offer, next.how);
    return seeOther('/today');
  }
  const api = stripe();
  if (!api || !l.email) return seeOther('/today?e=stripe');
  try {
    await markNextBlockCheckout(db(), l, next.offer);
    const c = await api.createCheckout({ plan: 'block', email: l.email, pendingId: l.id, origin: siteOrigin(req), cancelPath: '/today' });
    return seeOther(c.url);
  } catch (e) {
    console.log(JSON.stringify({ msg: 'stripe checkout failed', error: String(e) }));
    return seeOther('/today?e=stripe');
  }
}

export const GET = () => seeOther('/today');
