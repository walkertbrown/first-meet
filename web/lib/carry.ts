// The next block (plan 5.32): what carries over from the block before. Her working weights at 90%
// (a lift she never found has no weight, so its finder runs), and her best judged lift as her cap
// until she sets a new one: a good meet attempt, or the cap her training had earned with lights.
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, sessions, type Carry, type Lift } from '@/db/schema';
import { lifterCaps } from '@/lib/meet-flow';
import { LIFTS } from '@/lib/meet';
import { PROGRAM, carriedWeight, liftStates } from '@/lib/program';
import { loadTraining, type LifterRow } from '@/lib/training';

export async function carryFor(db: Db, l: LifterRow, now = new Date()): Promise<Carry | null> {
  const t = await loadTraining(db, l.id);
  if (!t || !l.meetId) return null;
  const states = liftStates(t.profile, t.history);
  const caps = await lifterCaps(db, l);
  const good = await db.select().from(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, l.meetId), eq(attempts.call, 'white')));
  const carry: Carry = { since: now.toISOString(), fromMeetId: l.meetId, lifts: {}, caps: {} };
  for (const lift of LIFTS as Lift[]) {
    const s = states[lift];
    if (s.found && (s.weight !== null || s.dumbbells)) {
      carry.lifts[lift] = {
        weight: s.weight === null ? null : carriedWeight(t.profile, lift, s.weight),
        reps: PROGRAM.home.startReps, tempo: false, dumbbells: s.dumbbells,
      };
    }
    const c = caps[lift];
    let best = c.judged ? { cap: c.cap, at: (c.at ?? now).toISOString(), ...(l.division === 'home' ? { weight: c.weight } : {}) } : null;
    for (const a of good.filter(a => a.lift === lift)) {
      const at = (a.judgedAt ?? now).toISOString();
      if (l.division === 'barbell') { if (!best || a.weight > best.cap) best = { cap: a.weight, at }; }
      else if (a.repsDeclared && (!best || a.weight > (best.weight ?? 0) || (a.weight === best.weight && a.repsDeclared > best.cap))) best = { cap: a.repsDeclared, at, weight: a.weight };
    }
    if (best) carry.caps[lift] = best;
  }
  return carry;
}

/** A session she opened in the old block and never finished goes, so the new block's week 1 can open. */
export const dropOpenSessions = (db: Db, lifterId: string) =>
  db.delete(sessions).where(and(eq(sessions.lifterId, lifterId), isNull(sessions.doneAt)));
