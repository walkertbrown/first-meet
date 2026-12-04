// The demo referee (plan 5.36): a demo lifter decides their own close call. Demo only; no
// sign-in beyond the demo's own session.
//   POST {lights: [l, head, r], reasons?: [l, head, r], rep?} → {call, lights}
import { db, hasDb } from '@/db';
import { clipAfterLights } from '@/lib/card/clip-job';
import { saveLights, type SaveInput } from '@/lib/referee';
import { botOn } from '@/lib/referee/words';
import { sessionFrom } from '@/lib/session';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, { params }: Ctx) {
  // B (3.4d, 5.36): no referee page, and nothing for one to save to
  if (!botOn()) return Response.json({ error: 'not here' }, { status: 404 });
  if (!hasDb()) return Response.json({ error: 'no database' }, { status: 503 });
  const s = sessionFrom(req);
  if (!s || s.kind !== 'demo') return Response.json({ error: 'demo only' }, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: 'no such close call' }, { status: 404 });
  const body = await req.json().catch(() => null) as SaveInput | null;
  if (!body || typeof body !== 'object') return Response.json({ error: 'bad body' }, { status: 400 });
  const { status, ...rest } = await saveLights(db(), id, { kind: 'demo', lifterId: s.lifterId }, { lights: body.lights, reasons: Array.isArray(body.reasons) ? body.reasons : null, reason: body.reason ?? null, rep: body.rep ?? null });
  if (status === 200) await clipAfterLights(db(), id);
  return Response.json(rest, { status });
}
