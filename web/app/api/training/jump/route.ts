// POST /api/training/jump {week} (Me's "Jump to week <n>", demo lifters only, phase 7).
import { db, hasDb } from '@/db';
import { jumpToWeek, loadTraining } from '@/lib/training';
import { seeOther, trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const l = await trainingLifter(req);
  if (!l || !l.isDemo || !l.blockStart) return seeOther('/today');
  const form = await req.formData().catch(() => null);
  const week = Number(form?.get('week'));
  if (!Number.isInteger(week) || week < 1 || week > 12) return seeOther('/me');
  const t = await loadTraining(db(), l.id);
  if (t) await jumpToWeek(db(), t, week);
  return seeOther('/today');
}

export const GET = () => seeOther('/me');
