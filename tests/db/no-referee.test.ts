// B (plan 3.4d step 11 item 9, "A missed, so B is in force"; CT-ITEM-123): with the referee bot off,
// close calls are let through with three whites, reason no_referee; a person can still change them
// before the board is final; the sample meet and the bot's own path are left as they were.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, events, lifters, meets, refereeJobs } from '../../web/db/schema';
import { afterCloseCall, letThrough, letThroughWaiting, noReferee } from '../../web/lib/referee/no-referee';
import { setSetting, TEST_ANSWERS_KEY } from '../../web/lib/referee/bot';
import { changeLights } from '../../web/lib/referee';
import { freshDb, MemStore, seed } from './setup';

const STAGING = { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' };
const WHITES = ['white', 'white', 'white'];

describe('B: no referee', () => {
  let db: Db, drop: () => Promise<void>;
  const store = new MemStore();
  beforeAll(async () => ({ db, drop } = await freshDb()));
  afterAll(async () => drop?.());

  async function closeCall(kind: 'real' | 'demo' | 'sample' = 'real', lift: 'squat' | 'bench' = 'squat', reason = lift === 'bench' ? 'bench_referee' : 'borderline_depth') {
    const { attempts: [id] } = await seed(db, store, 1, lift);
    const [a] = await db.update(attempts).set({ status: 'close_call', call: 'close', reason, judgedAt: sql`now() - interval '2 minutes'`, measures: { depth: 0.01 } })
      .where(eq(attempts.id, id)).returning();
    await db.update(meets).set({ kind }).where(eq(meets.id, a.meetId));
    return id;
  }
  const attempt = async (id: string) => (await db.select().from(attempts).where(eq(attempts.id, id)))[0];

  it('is in force with the bot off and no test answer; not with the bot on or a close-call test answer waiting', async () => {
    expect(await noReferee(db, {})).toBe(true);
    expect(await noReferee(db, { REFEREE_BOT: 'on' })).toBe(false);
    await setSetting(db, TEST_ANSWERS_KEY, 'red_white_white');
    expect(await noReferee(db, STAGING)).toBe(false);
    // a spot-check test answer is not a close call's: B still lets close calls through
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    expect(await noReferee(db, STAGING)).toBe(true);
    await setSetting(db, TEST_ANSWERS_KEY, '');
  });

  it('a close call: three whites, reason no_referee, the judge’s reason kept, an event, and nothing for the bot', async () => {
    const id = await closeCall();
    expect(await afterCloseCall(db, id, {})).toBe(true);
    const a = await attempt(id);
    expect(a).toMatchObject({ status: 'judged', call: 'white', lights: WHITES, reason: 'no_referee', refereeId: null });
    expect(a.measures).toMatchObject({ depth: 0.01, no_referee: true, close_reason: 'borderline_depth' });
    const [ev] = await db.select().from(events).where(sql`${events.kind} = 'let_through' and ${events.attemptId} = ${id}`);
    expect(ev.detail).toMatchObject({ close_reason: 'borderline_depth' });
    expect((ev.detail as { waited_s: number }).waited_s).toBeGreaterThanOrEqual(110);
    expect(await db.select().from(refereeJobs)).toHaveLength(0);
    // a second time changes nothing
    expect(await letThrough(db, id)).toBe(false);
  });

  it('with the bot on, the close call waits for it, as before', async () => {
    const id = await closeCall();
    expect(await afterCloseCall(db, id, { REFEREE_BOT: 'on' })).toBe(false);
    expect(await attempt(id)).toMatchObject({ status: 'close_call', call: 'close', lights: null });
  });

  it('a bench and a demo close call go through too; the sample meet is never touched', async () => {
    const bench = await closeCall('real', 'bench');
    const demo = await closeCall('demo');
    const sample = await closeCall('sample');
    for (const id of [bench, demo]) expect(await letThrough(db, id)).toBe(true);
    expect((await attempt(bench)).measures).toMatchObject({ close_reason: 'bench_referee' });
    expect(await letThrough(db, sample)).toBe(false);
    expect(await attempt(sample)).toMatchObject({ status: 'close_call', lights: null });
  });

  it('the sweep lets through every close call still waiting, oldest first; with the bot on, none', async () => {
    await db.update(attempts).set({ status: 'judged' }).where(eq(attempts.status, 'close_call'));
    const older = await closeCall();
    await db.update(attempts).set({ judgedAt: sql`now() - interval '1 hour'` }).where(eq(attempts.id, older));
    const newer = await closeCall('demo', 'bench');
    const sample = await closeCall('sample');
    expect(await letThroughWaiting(db, { REFEREE_BOT: 'on' })).toEqual([]);
    expect(await letThroughWaiting(db, {})).toEqual([older, newer]);
    expect(await attempt(sample)).toMatchObject({ status: 'close_call' });
    expect(await letThroughWaiting(db, {})).toEqual([]);
  });

  it('a person can still change the lights before the board is final; a demo’s or a final board’s, never', async () => {
    const id = await closeCall();
    await letThrough(db, id);
    const [ref] = await db.insert(lifters).values({ cardName: 'Ref', isReferee: true }).returning();
    const r = await changeLights(db, id, ref.id, { lights: ['red', 'red', 'white'], reasons: ['depth', 'depth', null] });
    expect(r).toMatchObject({ status: 200, call: 'red' });
    const a = await attempt(id);
    expect(a).toMatchObject({ call: 'red', lights: ['red', 'red', 'white'], reason: 'depth', refereeId: ref.id });
    expect(a.measures).toMatchObject({ referee_changed: true, close_reason: 'borderline_depth' });
    expect((a.measures as Record<string, unknown>).no_referee).toBeUndefined();

    const demo = await closeCall('demo');
    await letThrough(db, demo);
    expect((await changeLights(db, demo, ref.id, { lights: ['red', 'red', 'red'], reasons: ['depth', 'depth', 'depth'] })).status).toBe(404);

    const fin = await closeCall();
    await letThrough(db, fin);
    await db.update(meets).set({ status: 'final' }).where(eq(meets.id, (await attempt(fin)).meetId));
    expect(await changeLights(db, fin, ref.id, { lights: ['red', 'red', 'red'], reasons: ['depth', 'depth', 'depth'] })).toMatchObject({ status: 409, error: 'the board is final' });
  });
});
