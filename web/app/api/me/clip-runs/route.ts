// GET /api/me/clip-runs (staging only, item 119's staging run): her card clip's runs, so the e2e can count them.
// {attempt_id, status, card_hash, remake_failed, waiting: {remake, due, running} | null, queued: [at...], runs: [{kind, at, remake}],
//  bench: {"1": id, ...}} (her bench attempts on the meet, so the test referee can change one: /referee lists them only with the bot on)
// Anywhere but staging, a 404, as /signin/test.
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db, hasDb } from '@/db';
import { attempts, events, judgeQueue, lifters } from '@/db/schema';
import { cardFor } from '@/lib/card/card-data';
import { sessionFrom } from '@/lib/session';
import { testSigninOn } from '@/lib/test-signin';

export const dynamic = 'force-dynamic';

/** A clip run's end, made or not: one of these per run. */
const RUN_KINDS = ['clip_rendered', 'clip_requeued', 'clip_failed', 'clip_remake_requeued', 'clip_remake_failed'] as const;

export async function GET(req: Request) {
  if (!testSigninOn(process.env, req.headers.get('host')) || !hasDb()) return new Response('Not found', { status: 404 });
  const s = sessionFrom(req);
  if (!s) return Response.json({ error: 'sign in first' }, { status: 401 });
  const [l] = await db().select().from(lifters).where(eq(lifters.id, s.lifterId));
  const card = l && !l.deletedAt ? await cardFor(db(), l) : null;
  if (!card?.clip) return Response.json({ error: 'no card clip' }, { status: 404 });
  const id = card.clip.attemptId;
  const [a] = await db().select({ status: attempts.clipStatus, hash: attempts.clipCardHash, failed: attempts.clipRemakeFailed }).from(attempts).where(eq(attempts.id, id));
  const [q] = await db().select().from(judgeQueue).where(and(eq(judgeQueue.attemptId, id), eq(judgeQueue.kind, 'clip')));
  const ev = await db().select().from(events)
    .where(and(eq(events.attemptId, id), inArray(events.kind, [...RUN_KINDS, 'clip_remake_queued'])))
    .orderBy(asc(events.id));
  const benches = l.meetId ? await db().select({ id: attempts.id, n: attempts.number }).from(attempts)
    .where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, l.meetId), eq(attempts.lift, 'bench'))) : [];
  return Response.json({
    attempt_id: id, status: a?.status ?? null, card_hash: a?.hash ?? null, remake_failed: a?.failed ?? false,
    waiting: q ? { remake: q.remake, due: q.nextTryAt.toISOString(), running: !!q.workerId } : null,
    queued: ev.filter(e => e.kind === 'clip_remake_queued').map(e => e.at.toISOString()),
    runs: ev.filter(e => e.kind !== 'clip_remake_queued').map(e => ({ kind: e.kind, at: e.at.toISOString(), remake: e.kind.startsWith('clip_remake') || (e.detail as { remake?: boolean } | null)?.remake === true })),
    bench: Object.fromEntries(benches.map(b => [String(b.n), b.id])),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
