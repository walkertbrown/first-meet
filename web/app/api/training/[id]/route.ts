// POST /api/training/<session id> (a session's screens, plan 5.16–5.18), JSON:
//   {op: 'set', movement, setNo, kind, weight, repsTarget, repsDone, feel?}  a set done (or corrected)
//   {op: 'feel', movement, feel}                                           "How did that feel?"
//   {op: 'skip_film'}                                                      "Not today" (5.17)
//   {op: 'judged', movement, lights}                                       a judged set's lights (the weight is the plan's); answers its id,
//                                                                          allWhite, and raised/cap/capWeight
//   {op: 'clip', judged_id, type, bytes}                                   "Keep this clip": a PUT link for exactly `bytes`
//   {op: 'clip_done', judged_id, type}                                     the clip is up: kept on the judged set
//   {op: 'finish', hurt}                                                   "Finish session"
import { db, hasDb } from '@/db';
import type { RepLight } from '@/db/schema';
import { HURTS, checkSet, finishSession, judgedCount, judgedTarget, keepJudgedClip, loadTraining, logFeel, logSet, markClipOfferSwept, offerJudgedClip, ownJudged, ownSession, parseSet, saveJudged, skipFilm, staleClipOffers } from '@/lib/training';
import { SIZED_PUT_SECONDS, extOf, hasR2, keys, r2 } from '@/lib/r2';
import { trainingLifter } from '@/lib/training-http';
import type { Feel, Hurt } from '@/lib/program';

export const dynamic = 'force-dynamic';

/** A kept training clip's most bytes: 90 s at 2.5 Mbps is about 28 MB. */
const CLIP_MAX_BYTES = 40 * 1024 * 1024;

/** A session's most judged sets: one filmed set, with room for "Film again" (item 2 bounds the uploads). */
const JUDGED_PER_SESSION = 10;

const bad = (error: string, status = 422) => Response.json({ error }, { status });

/** Clips whose link ran out with no `clip_done` go (NerdCider, phase 7, item 2). Runs on the clip calls
 *  and on "Finish session"; a failure here never fails her request. */
async function sweepClipOffers() {
  try {
    for (const j of await staleClipOffers(db(), new Date(), SIZED_PUT_SECONDS)) {
      for (const ext of ['webm', 'mp4'] as const) await r2().remove(keys.trainingClip(j.lifterId, j.id, ext));
      await markClipOfferSwept(db(), j.id);
    }
  } catch (e) {
    console.log(JSON.stringify({ msg: 'clip_sweep_failed', error: String(e).slice(0, 200) }));
  }
}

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
      // the weight is the program's, never the phone's (NerdCider, phase 7, item 1)
      const parsed = parseSet(b);
      const t = parsed && await loadTraining(db(), l.id);
      const s = parsed && t ? checkSet(t, row, parsed) : null;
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
      // today's judged lift at the weight the program set, whatever the phone says (item 1)
      const t = await loadTraining(db(), l.id);
      const want = t && judgedTarget(t, row, b.movement);
      if (!want || lights.length > want.most) return bad('that isn’t today’s judged set');
      if (await judgedCount(db(), row.id) >= JUDGED_PER_SESSION) return bad('that’s enough filming for one session', 429);
      const j = await saveJudged(db(), l.id, row.id, { movement: want.movement, weight: want.weight, lights });
      return Response.json({ ok: true, id: j.id, allWhite: j.allWhite, raised: j.raised, cap: j.cap, capWeight: j.capWeight });
    }
    case 'clip':
    case 'clip_done': {
      const j = await ownJudged(db(), l.id, row.id, b.judged_id);
      if (!j) return bad('not your set', 404);
      const ext = typeof b.type === 'string' && b.type.length <= 80 ? extOf(b.type) : null;
      if (!ext) return bad('that clip type isn’t one we keep');
      if (!hasR2()) return bad('First Meet is having a moment', 503);
      const key = keys.trainingClip(l.id, j.id, ext);
      if (hasR2()) await sweepClipOffers();
      if (b.op === 'clip') {
        // the size is said up front and signed into the link, so nothing bigger can be put (item 2)
        const bytes = typeof b.bytes === 'number' && Number.isInteger(b.bytes) ? b.bytes : 0;
        if (bytes <= 0) return bad('say how big the clip is');
        if (bytes > CLIP_MAX_BYTES) return bad('that clip is too big to keep', 413);
        await offerJudgedClip(db(), j.id);
        return Response.json({ ok: true, url: await r2().signedPutSized(key, bytes, b.type as string) });
      }
      const h = await r2().head(key);
      if (!h) return bad('the clip didn’t arrive', 409);
      if (h.bytes > CLIP_MAX_BYTES) { await r2().remove(key); return bad('that clip is too big to keep', 413); }
      await keepJudgedClip(db(), j.id, key);
      // a kept clip switched to the other type: the one it replaces goes now, so no copy of her video is left
      // behind (third fail's rulings; the privacy page)
      if (j.clipKey && j.clipKey !== key) await r2().remove(j.clipKey);
      return Response.json({ ok: true });
    }
    case 'finish': {
      const h = b.hurt as Hurt;
      if (!HURTS.includes(h)) return bad('choose an answer');
      if (!row.doneAt) await finishSession(db(), row.id, h);
      if (hasR2()) await sweepClipOffers();
      return Response.json({ ok: true });
    }
    default:
      return bad('unknown op');
  }
}
