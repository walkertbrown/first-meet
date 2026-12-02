// POST /api/join/start (5.8, step 1): the meet she was offered and her division, into the join cookie.
import { db, hasDb } from '@/db';
import { joinFrom, offeredMeet } from '@/lib/join';
import { joinCookie, seeOther } from '@/lib/join-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const form = await req.formData().catch(() => null);
  const offer = await offeredMeet(db());
  if (!offer || form?.get('meet') !== offer.meet.id) return seeOther('/join');
  const d = form?.get('division') === 'home' ? 'home' : 'barbell';
  const prev = joinFrom(req);
  return seeOther('/join/about', [joinCookie({ m: offer.meet.id, d, ...(prev?.p ? { p: prev.p } : {}) })]);
}

export const GET = () => seeOther('/join');
