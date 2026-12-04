// Phase 9's load test, staging only (web/lib/load-test.ts): the failure part's switch holds every run start while
// leases still run out and requeue, and the cards part's totals land through the real clip path.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, events, judgeQueue, judgeWorkers, lifters, opsSettings } from '../../web/db/schema';
import { resetBackoff, tick, type Runner } from '../../web/lib/dispatcher';
import { markUploaded } from '../../web/lib/queue';
import { loadTotalAccount, PAUSE_KEY, PAUSE_MAX_MIN, pauseStarts, resumeStarts, startsPausedUntil } from '../../web/lib/load-test';
import { keys } from '../../web/lib/r2';
import { freshDb, MemStore, seed, URL_ } from './setup';

class FakeRunner implements Runner {
  starts: string[] = [];
  async start(workerId: string) { this.starts.push(workerId); return { ok: true as const, runId: `run-${workerId}` }; }
  async status() { return 'running'; }
}

const CT = { loaded: 0, squat: 2000, rack: 6000 };
const BIG = { runStartsPerMin: 100, cpuPerMin: 200, workersMax: 100 };
const STAGING = { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' };

describe.skipIf(!URL_)("phase 9's load test switches", () => {
  let db: Db, drop: () => Promise<void>;
  const store = new MemStore();
  const saved = { ...process.env };
  beforeAll(async () => ({ db, drop } = await freshDb()));
  afterAll(async () => drop?.());
  beforeEach(async () => {
    resetBackoff();
    Object.assign(process.env, STAGING);
    await db.delete(judgeQueue); await db.delete(judgeWorkers); await db.delete(events); await db.delete(attempts); await db.delete(opsSettings);
  });
  afterEach(() => {
    for (const k of Object.keys(STAGING)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  const queue = async (n: number) => { const { attempts: ids } = await seed(db, store, n); for (const id of ids) await markUploaded(db, store, id, CT); return ids; };

  it('while paused, nothing starts; a lease that runs out still requeues; after resume, workers start', async () => {
    const [held] = await queue(2);
    // one attempt held by a worker that was cancelled: its lease has run out
    await db.insert(judgeWorkers).values({ workerId: 'w-cancelled', runId: 'run-x', lastSeenAt: new Date() });
    await db.update(judgeQueue).set({ workerId: 'w-cancelled', leasedUntil: sql`now() - interval '1 second'`, startedAt: sql`now() - interval '3 minutes'` })
      .where(eq(judgeQueue.attemptId, held));
    const until = await pauseStarts(db, 5);
    expect(until.getTime() - Date.now()).toBeGreaterThan(4 * 60_000);
    const r = new FakeRunner();
    const t = await tick(db, r, BIG);
    expect(t.blockedBy).toBe('paused');
    expect(t.requeued).toEqual([held]);
    expect(t.waiting).toBe(2);   // the requeued one waits again at once
    expect(r.starts).toHaveLength(0);
    expect(await db.select().from(events).where(eq(events.kind, 'run_start'))).toHaveLength(0);
    await resumeStarts(db);
    const t2 = await tick(db, r, BIG);
    expect(t2.blockedBy).toBeUndefined();
    expect(r.starts).toHaveLength(2);
  });

  it('the switch is ignored on production, with the test sign-in off, once it has ended, or past its cap', async () => {
    await queue(1);
    await pauseStarts(db, 5);
    expect(await startsPausedUntil(db)).not.toBeNull();
    expect(await startsPausedUntil(db, new Date(), { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web' })).toBeNull();
    expect(await startsPausedUntil(db, new Date(), { RENDER_SERVICE_NAME: 'first-meet-web-staging' })).toBeNull();
    expect(await startsPausedUntil(db, new Date(Date.now() + 6 * 60_000))).toBeNull();
    const far = new Date(Date.now() + (PAUSE_MAX_MIN + 5) * 60_000).toISOString();
    await db.update(opsSettings).set({ value: far }).where(eq(opsSettings.key, PAUSE_KEY));
    expect(await startsPausedUntil(db)).toBeNull();
    // production's service starts as always with the row there
    process.env.RENDER_SERVICE_NAME = 'first-meet-web';
    await pauseStarts(db, 5);
    const r = new FakeRunner();
    const t = await tick(db, r, BIG);
    expect(t.blockedBy).toBeUndefined();
    expect(r.starts).toHaveLength(1);
  });

  it('asks for more than the cap get the cap; nonsense gets the default', async () => {
    const now = new Date('2026-12-05T08:00:00Z');
    expect((await pauseStarts(db, 60, now)).getTime() - now.getTime()).toBe(PAUSE_MAX_MIN * 60_000);
    expect((await pauseStarts(db, 'x', now)).getTime() - now.getTime()).toBe(5 * 60_000);
  });

  it("a load total: nine judged lifts on the sample good lift, her clip queued on the real queue, and no judged events", async () => {
    const { id, next } = await loadTotalAccount(db, 'Load t1 c0001');
    expect(next).toBe('/me/card');
    const [l] = await db.select().from(lifters).where(eq(lifters.id, id));
    expect(l).toMatchObject({ cardName: 'Load t1 c0001', isDemo: true });
    const list = await db.select().from(attempts).where(eq(attempts.lifterId, id));
    expect(list).toHaveLength(9);
    expect(list.every(a => a.status === 'judged' && a.call === 'white' && a.videoKey === keys.sample('good-lift-wabba.mp4') && a.commandTimes)).toBe(true);
    const clips = await db.select().from(judgeQueue).where(eq(judgeQueue.kind, 'clip'));
    expect(clips).toHaveLength(1);
    expect(list.find(a => a.id === clips[0].attemptId)?.clipStatus).toBe('queued');
    expect((await db.select().from(events).where(eq(events.kind, 'clip_queued'))).length).toBe(1);
    expect(await db.select().from(events).where(eq(events.kind, 'judged'))).toHaveLength(0);
  });
});
