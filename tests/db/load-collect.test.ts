// Phase 9's collector (load/collect.mjs) on a real Postgres: it finds a run's lifters by name and reads the part's
// numbers, read only, and prints numbers only. Rows are made as a part leaves them.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, events, judgeWorkers, lifters } from '../../web/db/schema';
import { freshDb, MemStore, seed, URL_ } from './setup';

const run = promisify(execFile);
const at = (s: number) => new Date(Date.now() - 600_000 + s * 1000);

describe.skipIf(!URL_)('load/collect.mjs', () => {
  let db: Db, schema: string, drop: () => Promise<void>;
  beforeAll(async () => ({ db, schema, drop } = await freshDb(2)));
  afterAll(async () => drop?.());

  it("reads a part's numbers for its run, leaves other runs out, and finds clip runs that failed on the end card", async () => {
    const store = new MemStore();
    const { attempts: ids } = await seed(db, store, 5);
    const rows = await db.select().from(attempts).where(inArray(attempts.id, ids));
    const name = (i: number) => (i < 4 ? `Load t9 burst ${i}-0` : 'Load t8 burst 0-0');
    for (const [i, a] of rows.entries()) await db.update(lifters).set({ cardName: name(i) }).where(eq(lifters.id, a.lifterId));
    const set = (i: number, v: Partial<typeof attempts.$inferInsert>) => db.update(attempts).set(v).where(eq(attempts.id, rows[i].id));
    await set(0, { status: 'judged', call: 'white', uploadedAt: at(0), judgedAt: at(30) });
    await set(1, { status: 'judged', call: 'red', uploadedAt: at(5), judgedAt: at(45) });
    await set(2, { status: 'close_call', call: 'close', reason: 'judge_unavailable', uploadedAt: at(10), judgedAt: at(200) });
    await set(3, { status: 'queued', uploadedAt: at(20) });
    await set(4, { status: 'judged', uploadedAt: at(0), judgedAt: at(500) }); // another run
    for (const [i, s] of [[0, 30], [1, 40], [4, 500]] as const) {
      await db.insert(events).values({ kind: 'judged', attemptId: rows[i].id, detail: { upload_to_lights_s: s } });
    }
    await db.insert(judgeWorkers).values([
      { workerId: 'w-a', runId: 'r-a', startedAt: at(1), endedAt: at(60), lastSeenAt: at(60), attemptsDone: 2 },
      { workerId: 'w-b', runId: 'r-b', startedAt: at(2), endedAt: at(50), lastSeenAt: at(50), attemptsDone: 0 },
    ]);
    await db.insert(events).values([
      { kind: 'run_start', at: at(1), detail: {} },
      { kind: 'run_start_failed', at: at(3), detail: { status: 429 } },
    ]);
    const env = { ...process.env, DATABASE_URL: URL_!, DB_SCHEMA: schema };
    const { stdout } = await run('node', ['load/collect.mjs', '--run', 't9', '--part', 'burst'], { env });
    const num = (k: string) => new RegExp(`\\n  ${k}: ([^\\n]+)`).exec(stdout)?.[1];
    expect(num('uploaded')).toBe('4');
    expect(num('lost')).toBe('1');
    expect(num('judge_unavailable')).toBe('1');
    expect(num('upload_to_lights_median_s')).toBe('35');
    expect(num('longest_queue')).toBe('4');
    expect(num('drain_s')).toBe('-');
    expect(num('most_poses_workers_alive')).toBe('2');
    expect(num('attempts_per_poses_worker')).toBe('1');
    expect(num('run_start_429')).toBe('1');
    expect(stdout).not.toMatch(/Load t9|r-a|w-a/);

    // cards: a clip run that waited out the end card
    const { attempts: [c] } = await seed(db, store, 1);
    const [ca] = await db.select().from(attempts).where(eq(attempts.id, c));
    await db.update(lifters).set({ cardName: 'Load t9 cards 1-0' }).where(eq(lifters.id, ca.lifterId));
    await db.update(attempts).set({ status: 'judged', judgedAt: at(100), clipStatus: 'queued' }).where(eq(attempts.id, c));
    await db.insert(events).values({ kind: 'clip_requeued', attemptId: c, detail: { why: 'end card not drawn in 150 s' } });
    const cards = (await run('node', ['load/collect.mjs', '--run', 't9', '--part', 'cards'], { env })).stdout;
    expect(cards).toMatch(/\n  clip_runs_failed_on_end_card: 1\n/);
    expect(cards).toMatch(/\n  clips_still_going: 1\n/);

    const bad = await run('node', ['load/collect.mjs', '--run', "x' or 1=1"], { env }).catch(e => e);
    expect(bad.code).toBe(2);
  });
});
