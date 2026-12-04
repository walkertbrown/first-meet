// POST /api/training/demo (/demo's "Try training", phase 7): a demo lifter at week 1 of a block that
// started this Monday, the 7-day demo session cookie, then Today.
import { db, hasDb } from '@/db';
import { cookieHeader, encodeSession } from '@/lib/session';
import { startTrainingDemo } from '@/lib/training';
import { seeOther } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const form = await req.formData().catch(() => null);
  const lifter = await startTrainingDemo(db(), { cardName: form?.get('card_name'), division: form?.get('division') });
  const s = encodeSession(lifter.id, 'demo');
  return seeOther('/today', { 'set-cookie': cookieHeader(s.value, s.maxAge) });
}

export const GET = () => seeOther('/demo');
