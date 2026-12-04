// POST /api/training/<session id> (a session's screens, plan 5.16–5.18), JSON:
//   {op: 'set', movement, setNo, kind, weight, repsTarget, repsDone, feel?}  a set done (or corrected)
//   {op: 'feel', movement, feel}                                           "How did that feel?"
//   {op: 'skip_film'}                                                      "Not today" (5.17)
//   {op: 'judged', movement, weight, lights}                               a judged set's lights
//   {op: 'finish', hurt}                                                   "Finish session"
import { db, hasDb } from '@/db';
import type { RepLight } from '@/db/schema';
import { HURTS, finishSession, logFeel, logSet, ownSession, parseSet, saveJudged, skipFilm } from '@/lib/training';
import { trainingLifter } from '@/lib/training-http';
import type { Feel, Hurt } from '@/lib/program';

export const dynamic = 'force-dynamic';

const bad = (error: string, status = 422) => Response.json({ error }, { status });

function parseLights(v: unknown): RepLight[] | null {
  if (!Array.isArray(v) || v.length > 30) return null;
  const out: RepLight[] = [];
  for (const x of v) {
    const c = (x as { call?: unknown })?.call;
    if (c !== 'white' && c !== 'red' && c !== 'close') return null;
    const r = (x as { reason?: unknown }).reason;
    out.push({ call: c, reason: typeof r === 'string' ? r.slice(0, 40) : null } as RepLight);
  }
  return out;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!hasDb()) return bad('First Meet is having a moment', 503);
  const l = await trainingLifter(req);
  if (!l) return bad('sign in first', 401);
  const row = await ownSession(db(), l.id, (await params).id);
  if (!row) return bad('not your session', 404);
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return bad('send JSON');
  const late = row.doneAt && Date.now() - row.doneAt.getTime() > 86_400_000;
  if (late) return bad('that session is closed', 409);
  switch (b.op) {
    case 'set': {
      const s = parseSet(b);
      if (!s) return bad('that set doesn’t look right');
      await logSet(db(), row.id, s);
      return Response.json({ ok: true });
    }
    case 'feel': {
      const f = b.feel as Feel;
      if (!['easy', 'right', 'hard'].includes(f) || typeof b.movement !== 'string') return bad('choose a feel');
      await logFeel(db(), row.id, b.movement, f);
      return Response.json({ ok: true });
    }
    case 'skip_film':
      await skipFilm(db(), row.id);
      return Response.json({ ok: true });
    case 'judged': {
      const lights = parseLights(b.lights);
      if (!lights || !lights.length || typeof b.movement !== 'string') return bad('no lights to save');
      const w = typeof b.weight === 'number' ? b.weight : null;
      const j = await saveJudged(db(), l.id, row.id, { movement: b.movement, weight: w, lights });
      return Response.json({ ok: true, id: j.id, allWhite: j.allWhite });
    }
    case 'finish': {
      const h = b.hurt as Hurt;
      if (!HURTS.includes(h)) return bad('choose an answer');
      if (!row.doneAt) await finishSession(db(), row.id, h);
      return Response.json({ ok: true });
    }
    default:
      return bad('unknown op');
  }
}
