// POST /api/me/corner-link: "Make a new link (the old one stops working)" (plan 5.22).
import { db, hasDb } from '@/db';
import { newCornerLink } from '@/lib/settings';
import { trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: 'First Meet is having a moment' }, { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return Response.json({ error: 'sign in first' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'json, please' }, { status: 415 });
  return Response.json({ token: await newCornerLink(db(), l.id) });
}
