// POST /api/training/start (Today's "Start session", plan 5.15): opens today's session and goes to it.
import { db, hasDb } from '@/db';
import { loadTraining, startSession, todayPlace } from '@/lib/training';
import { seeOther, trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return seeOther('/signin');
  const t = await loadTraining(db(), l.id);
  const p = t && todayPlace(t);
  if (!t || !p || p.kind !== 'session') return seeOther('/today');
  const row = await startSession(db(), t, p.week, p.day);
  return seeOther(`/session/${row.id}`);
}

export const GET = () => seeOther('/today');
