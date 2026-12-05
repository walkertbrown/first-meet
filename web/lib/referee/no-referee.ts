// B (plan 3.4d step 11 item 9, "A missed, so B is in force"; item 123). The referee bot stays off, so
// nothing waits for a referee: every close call, every Barbell bench, `judge_unavailable` and the
// lost-track benches get three white lights as soon as the judge is done, saved with reason
// `no_referee`. Nothing goes to Anthropic. A person with the referee role can still change them on
// /referee before the board is final (changeLights).
//
// The bot's code stays, unused: with REFEREE_BOT on, or a staging test answer waiting for the next
// close call (item 103), close calls go to it as before.
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, meets, type Light } from '@/db/schema';
import { logEvent, publish } from '@/lib/queue';
import { clipAfterLights } from '@/lib/card/clip-job';
import { pendingTestAnswers } from '@/lib/referee/bot';
import { SPOT_TEST } from '@/lib/referee/spot';
import { botOn } from '@/lib/referee/words';

export const NO_REFEREE = 'no_referee';
const WHITES: Light[] = ['white', 'white', 'white'];

/** B is in force: the bot is off, and no staging test answer is waiting for a close call. */
export async function noReferee(db: Db, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (botOn(env)) return false;
  const pending = await pendingTestAnswers(db, env);
  return !pending || pending === SPOT_TEST;
}

/**
 * One close call let through: three whites, reason `no_referee`. The close call's own reason stays in
 * measures (`close_reason`), so her clip still shows what the judge saw. Only a close call moves; a
 * person who saved lights first stands. The sample meet's attempts are never touched (the bot never
 * took them either).
 */
export async function letThrough(db: Db, attemptId: string): Promise<boolean> {
  const saved = await db.transaction(async tx => {
    const [a] = await tx.select({ reason: attempts.reason, lifterId: attempts.lifterId, judgedAt: attempts.judgedAt, kind: meets.kind })
      .from(attempts).innerJoin(meets, eq(meets.id, attempts.meetId)).where(eq(attempts.id, attemptId));
    if (!a || a.kind === 'sample') return null;
    const measures = { no_referee: true, close_reason: a.reason };
    const [u] = await tx.update(attempts).set({
      status: 'judged', call: 'white', lights: WHITES, reason: NO_REFEREE, refereeId: null,
      measures: sql`coalesce(${attempts.measures}, '{}'::jsonb) || ${JSON.stringify(measures)}::jsonb`,
    }).where(and(eq(attempts.id, attemptId), eq(attempts.status, 'close_call'))).returning({ id: attempts.id });
    return u ? a : null;
  });
  if (!saved) return false;
  await logEvent(db, 'let_through', { close_reason: saved.reason, waited_s: saved.judgedAt ? Math.round((Date.now() - new Date(saved.judgedAt).getTime()) / 1000) : null }, attemptId);
  await publish(db, { kind: 'attempt', attempt_id: attemptId, lifter_id: saved.lifterId, status: 'judged' });
  // three whites can give her a total, as any lights do: her clip is queued then (3.9 step 6)
  await clipAfterLights(db, attemptId);
  return true;
}

/** After the judge makes a close call: let it through when B is in force. False: it waits, as before. */
export async function afterCloseCall(db: Db, attemptId: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (!(await noReferee(db, env))) return false;
  return letThrough(db, attemptId);
}

/**
 * The sweep (each dispatcher tick and referee worker tick): any close call still waiting with B in
 * force is let through, oldest first. It catches the ones made inside the dispatcher's own
 * transaction (a lease that ran out twice, 15 minutes of failed starts) and any left from before B.
 */
export async function letThroughWaiting(db: Db, env: Record<string, string | undefined> = process.env, limit = 50): Promise<string[]> {
  if (!(await noReferee(db, env))) return [];
  const rows = await db.execute<{ id: string }>(sql`
    select a.id from ${attempts} a join ${meets} m on m.id = a.meet_id
    where a.status = 'close_call' and m.kind <> 'sample'
    order by coalesce(a.judged_at, a.uploaded_at, a.created_at) asc
    limit ${limit}`);
  const out: string[] = [];
  for (const r of rows) if (await letThrough(db, r.id)) out.push(r.id);
  return out;
}
