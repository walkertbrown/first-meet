// GET /signin/link?t= (5.13): the emailed link. It works for 15 minutes, once; then Welcome, signed in.
import { db, hasDb } from '@/db';
import { redeemLink } from '@/lib/auth';
import { seeOther } from '@/lib/join-http';
import { cookieHeader, encodeSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const t = new URL(req.url).searchParams.get('t') ?? '';
  const id = await redeemLink(db(), t);
  if (!id) return seeOther('/signin?expired=1');
  const s = encodeSession(id, 'lifter');
  return seeOther('/welcome', [cookieHeader(s.value, s.maxAge)]);
}
