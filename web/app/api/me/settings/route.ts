// POST /api/me/settings {field: value, …}: one save from Me (plan 5.22). Only the fields sent change.
// JSON only, so a form on another site can't send it.
import { db, hasDb } from '@/db';
import { saveSettings, type SettingsPatch } from '@/lib/settings';
import { trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: 'First Meet is having a moment' }, { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return Response.json({ error: 'sign in first' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'json, please' }, { status: 415 });
  const body = await req.json().catch(() => null) as SettingsPatch | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'json, please' }, { status: 400 });
  const r = await saveSettings(db(), l, body);
  if (r.status !== 200) return Response.json({ error: r.error, field: r.field }, { status: r.status });
  const x = r.lifter;
  return Response.json({ ok: true, units: x.units, division: x.division, session_days: x.sessionDays, home_weights: x.homeWeights, bar_weight: x.barWeight });
}
