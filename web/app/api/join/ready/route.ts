// POST /api/join/ready (5.10, step 3): the eight answers; any yes needs the doctor box ticked.
import { db, hasDb } from '@/db';
import { joinFrom, parseReady, pendingRow, saveReady } from '@/lib/join';
import { seeOther } from '@/lib/join-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const row = await pendingRow(db(), joinFrom(req));
  if (!row) return seeOther('/join/about');
  const r = parseReady(await req.formData().catch(() => new FormData()));
  if (!r.ok) return seeOther(`/join/ready?e=${r.reason}`);
  await saveReady(db(), row.id, r);
  return seeOther('/join/rules');
}

export const GET = () => seeOther('/join/ready');
