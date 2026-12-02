// POST /api/join/rules (5.11, step 4): "I've read this and I agree."
import { db, hasDb } from '@/db';
import { joinFrom, pendingRow, saveWaiver } from '@/lib/join';
import { seeOther } from '@/lib/join-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const row = await pendingRow(db(), joinFrom(req));
  if (!row) return seeOther('/join/about');
  if (!row.readinessOkAt) return seeOther('/join/ready');
  const form = await req.formData().catch(() => new FormData());
  if (form.get('agree') !== 'on') return seeOther('/join/rules?e=agree');
  await saveWaiver(db(), row.id);
  return seeOther('/join/pay');
}

export const GET = () => seeOther('/join/rules');
