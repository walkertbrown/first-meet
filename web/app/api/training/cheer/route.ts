// POST /api/training/cheer {session_id, kind}: she cheers a flightmate's session finished today, from
// /flight (plan 5.21, look 5.8). One cheer per session, from her.
import { db, hasDb } from '@/db';
import { sendSessionCheer } from '@/lib/flight';
import { trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: 'First Meet is having a moment' }, { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return Response.json({ error: 'sign in first' }, { status: 401 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: 'json, please' }, { status: 400 });
  const r = await sendSessionCheer(db(), l, body);
  return r.status === 200 ? Response.json({ kind: r.kind }) : Response.json({ error: r.error }, { status: r.status });
}
