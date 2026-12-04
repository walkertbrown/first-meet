// Phase 9's load test (plan, "Meet weekend at scale"), staging only. Two things the test needs that a visitor
// never reaches:
// - the failure part's switch: for a few minutes the dispatcher starts no runs at all (its leases still run out
//   and requeue), set and cleared through staging's test route. Render's Workflows can't be paused, so this is
//   what "the dispatcher stops starting workers" is; the workers in flight are cancelled by load/cancel-workers.mjs.
// - the cards part's totals: a new demo lifter with nine judged lifts on sample clips, her total landing through
//   the real path (clipAfterLights: her clip queued and her cards drawn ahead), 200 of them in a minute.
// Both are guarded twice: the route answers 404 off staging (testSigninOn), and the dispatcher ignores the
// switch unless the test sign-in is on and the service isn't production's, so a row copied to production's
// schema by mistake still does nothing.
import { eq } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, lifters, opsSettings, type Lift } from '@/db/schema';
import { LIFTS } from '@/lib/meet';
import { cleanCardName, demoMeet, demoOpener, newCornerToken } from '@/lib/demo';
import { keys } from '@/lib/r2';
import { clipAfterLights } from '@/lib/card/clip-job';
import { PRODUCTION_SERVICE } from '@/lib/test-signin';
import { CLIPS } from '@/lib/sample-clip';

export const PAUSE_KEY = 'load_pause_starts_until';
export const PAUSE_DEFAULT_MIN = 5;
/** The longest the switch holds: it clears itself, so a test that dies never leaves staging without workers. */
export const PAUSE_MAX_MIN = 10;

/**
 * Whether this service honours the switch at all: staging's test sign-in on, not production's service, and
 * staging's `LOAD_TEST_WINDOW` setting on (ruled Dec 3, gap 17): it is on only for the load test's window, so the
 * switch, which has no sign-in of its own, answers 404 the rest of the time.
 */
export function pauseHonoured(env: Record<string, string | undefined> = process.env): boolean {
  return env.STAGING_TEST_SIGNIN === 'on' && env.RENDER_SERVICE_NAME !== PRODUCTION_SERVICE && env.LOAD_TEST_WINDOW === 'on';
}

/** Minutes asked for, as the switch takes them: a whole number from 1 to PAUSE_MAX_MIN, PAUSE_DEFAULT_MIN if unreadable. */
export function pauseMinutes(v: unknown): number {
  const n = Math.round(Number(v));
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return PAUSE_DEFAULT_MIN;
  return Math.min(PAUSE_MAX_MIN, Math.max(1, n));
}

/** Starts no runs until `minutes` from now. Returns when it ends. */
export async function pauseStarts(db: Db, minutes: unknown, now = new Date()): Promise<Date> {
  const until = new Date(now.getTime() + pauseMinutes(minutes) * 60_000);
  await db.insert(opsSettings).values({ key: PAUSE_KEY, value: until.toISOString() })
    .onConflictDoUpdate({ target: opsSettings.key, set: { value: until.toISOString(), updatedAt: now } });
  return until;
}

export async function resumeStarts(db: Db): Promise<void> {
  await db.delete(opsSettings).where(eq(opsSettings.key, PAUSE_KEY));
}

/** When the switch ends, if it is on now and this service honours it; else null. */
export async function startsPausedUntil(db: Db, now = new Date(), env: Record<string, string | undefined> = process.env): Promise<Date | null> {
  if (!pauseHonoured(env)) return null;
  const [row] = await db.select({ value: opsSettings.value }).from(opsSettings).where(eq(opsSettings.key, PAUSE_KEY));
  if (!row) return null;
  const until = new Date(row.value);
  // never longer than the cap from now, whatever the row says
  if (!Number.isFinite(until.getTime()) || until <= now || until.getTime() - now.getTime() > PAUSE_MAX_MIN * 60_000) return null;
  return until;
}

const GOOD = CLIPS.find(c => c.id === 'good-lift')!;
const SAMPLE = GOOD.file;
const sampleTimes = GOOD.meet!.command_times;

/**
 * A load-test lifter whose total has just settled: a new demo lifter (named by the test, so its numbers can be
 * found again), her nine lifts judged white on the sample good lift, then her last lift's lights through
 * clipAfterLights, as a referee's or the judge's would. Her clip is queued on the real queue and a real
 * render_clip run makes it. No `judged` events: the steady part's numbers stay the judge's own.
 */
export async function loadTotalAccount(db: Db, cardName: unknown, now = new Date()): Promise<{ id: string; next: string }> {
  const meet = await demoMeet(db);
  const [l] = await db.insert(lifters).values({ cardName: cleanCardName(cardName), division: 'barbell', isDemo: true, meetId: meet.id, cornerToken: newCornerToken() }).returning({ id: lifters.id });
  const rows = await db.insert(attempts).values(LIFTS.flatMap((lift: Lift) => [1, 2, 3].map(number => {
    const o = demoOpener('barbell', lift);
    return {
      lifterId: l.id, meetId: meet.id, lift, number, weight: o.weight + (number - 1) * 5, repsDeclared: o.reps,
      status: 'judged' as const, call: 'white' as const, lights: ['white', 'white', 'white'] as ('white' | 'red')[],
      videoKey: keys.sample(SAMPLE), commandTimes: { ...sampleTimes }, judgedFrameMs: GOOD.judged_frame_ms ?? null,
      recordedAt: now, uploadedAt: now, judgedAt: now,
    };
  }))).returning({ id: attempts.id, lift: attempts.lift, number: attempts.number });
  const last = rows.find(r => r.lift === 'deadlift' && r.number === 3)!;
  await clipAfterLights(db, last.id);
  return { id: l.id, next: '/me/card' };
}
