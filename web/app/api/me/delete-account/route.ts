// POST /api/me/delete-account {confirm: "DELETE"}: "Cancel and delete my account" (plan 5.22).
// Her videos, card words and links go; on the board she shows as "A lifter". She's signed out.
import { db, hasDb } from '@/db';
import { r2 } from '@/lib/r2';
import { cookieHeader } from '@/lib/session';
import { deleteAccount } from '@/lib/settings';
import { trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: 'First Meet is having a moment' }, { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return Response.json({ error: 'sign in first' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'json, please' }, { status: 415 });
  const body = await req.json().catch(() => null) as { confirm?: unknown } | null;
  if (body?.confirm !== 'DELETE') return Response.json({ error: 'type DELETE' }, { status: 400 });
  try {
    await deleteAccount(db(), r2(), l.id);
  } catch (e) {
    console.error('delete account failed', (e as Error).message);
    return Response.json({ error: 'That didn’t work. Try again in a minute.' }, { status: 502 });
  }
  return Response.json({ ok: true }, { headers: { 'set-cookie': cookieHeader('', 0), 'cache-control': 'no-store' } });
}
