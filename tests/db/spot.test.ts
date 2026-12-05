// Spot checks on Postgres (plan 3.4d step 8, 5.33, 5.35's gate; items 104 and 105): who is checked,
// the job, the frames, the bot's one call (faked by staging's `spot_weight_1` only where Anthropic
// answers), the red it makes, a person standing over it, and "Make the board final" waiting for them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, lifters, meets, opsSettings, refereeJobs, reviews, spotChecks } from '../../web/db/schema';
import { LIFTS } from '../../web/lib/meet';
import { keys } from '../../web/lib/r2';
import { boardFinalReady } from '../../web/lib/meet-window';
import { framesJob, framesStarted, lease, runJob, setSetting, spotTick, spotTickLocked, sweep, BOT_LOCK_KEY, takeFrames, takeTestAnswer, TEST_ANSWERS_KEY, type FrameStore } from '../../web/lib/referee/bot';
import { changeLights } from '../../web/lib/referee';
import { decideSpot, landSpot, NO_REFEREE_FINDING, notSameLifter, spotChecksDone, topThree } from '../../web/lib/referee/spot';
import { meetLifters } from '../../web/lib/host-data';
import { resultsLines, spotChangedLine } from '../../web/lib/referee/spot';
import { spotDesk } from '../../web/lib/referee/spot-desk';
import { PRODUCTION_SERVICE } from '../../web/lib/test-signin';
import { freshDb, MemStore, URL_ } from './setup';

class FramesStore extends MemStore implements FrameStore {
  async signedPut(key: string) { return `https://r2.test/${key}?put`; }
  async get(key: string) { return this.objects.has(key) ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])) : null; }
}

const STAGING = { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' };
const closes = new Date(Date.now() - 2 * 86_400_000);

describe.skipIf(!URL_)('spot checks', () => {
  let db: Db, drop: () => Promise<void>;
  const store = new FramesStore();
  beforeAll(async () => { ({ db, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  async function meet(slug: string, at = closes) {
    const [m] = await db.insert(meets).values({ slug, name: 'Winter 2027', kind: 'test', status: 'open', opensAt: new Date(at.getTime() - 86_400_000), closesAt: at }).returning();
    return m;
  }
  /** A Barbell lifter with nine judged whites, each clip in R2; `base` sets her total. */
  async function lifter(meetId: string, name: string, base: number, ageGroup = 'Open') {
    const [l] = await db.insert(lifters).values({ cardName: name, email: `${name.toLowerCase()}@first-meet.invalid`, division: 'barbell', units: 'kg', meetId, ageGroup }).returning();
    await db.insert(attempts).values(LIFTS.flatMap(lift => [1, 2, 3].map(number => ({
      lifterId: l.id, meetId, lift, number, weight: base + number * 10, status: 'judged' as const, call: 'white' as const,
      lights: ['white', 'white', 'white'] as const, videoKey: `meet/x/${l.id}/${lift}${number}.webm`, judgedFrameMs: 3000,
      commandTimes: lift === 'squat' ? { loaded: 200, squat: 1500, rack: 6000 } : { loaded: 200, start: 1000, rack: 5000 },
      recordedAt: closes, judgedAt: closes,
    }))).map(a => ({ ...a, lights: [...a.lights] })));
    for (const lift of LIFTS) for (const n of [1, 2, 3]) store.objects.set(`meet/x/${l.id}/${lift}${n}.webm`, 'video');
    return l;
  }
  const spot = async (lifterId: string) => (await db.select().from(spotChecks).where(eq(spotChecks.lifterId, lifterId)))[0];
  const squat1 = async (lifterId: string) => (await db.select().from(attempts).where(eq(attempts.lifterId, lifterId)))
    .find(a => a.lift === 'squat' && a.number === 1)!;

  it('the top 3 of each age group, by the board', async () => {
    const m = await meet('top3');
    const ids = [];
    for (const [i, base] of [100, 140, 120, 90].entries()) ids.push((await lifter(m.id, `Top${i}`, base)).id);
    const young = await lifter(m.id, 'Young', 50, '18–23');
    const top = topThree(await meetLifters(db, m.id));
    expect(top).toEqual([ids[1], ids[2], ids[0], young.id]);
  });

  it('none before the clip deadline; with the bot off and no test answer, B saves each as checked and the board doesn’t wait', async () => {
    const m = await meet('soon', new Date(Date.now() - 60_000));
    await lifter(m.id, 'Soon', 100);
    await spotTick(db, STAGING);
    expect(await db.select().from(spotChecks).where(eq(spotChecks.meetId, m.id))).toHaveLength(0);

    const late = await meet('waits');
    const ana = await lifter(late.id, 'Ana', 100);
    await spotTick(db, STAGING);
    // B (3.4d step 11 item 9): saved as checked when made, with no job and nothing sent anywhere
    expect(await spot(ana.id)).toMatchObject({ jobId: null, bot: NO_REFEREE_FINDING, person: null });
    expect((await squat1(ana.id)).spotChecked).toBe(true);
    expect(await db.select().from(refereeJobs).where(eq(refereeJobs.lifterId, ana.id))).toHaveLength(0);
    expect(await spotChecksDone(db, late.id)).toEqual({ done: true, waiting: 0 });
    expect(await boardFinalReady(db, late)).toEqual({ ok: true });
    // a person can still check it before the board is final; nobody has to
    expect(await decideSpot(db, ana.id, null, { outcome: 'checked', problems: [] })).toBe('ok');
    expect(await boardFinalReady(db, late)).toEqual({ ok: true });
  });

  it('item 104: "Spot check: weight not visible on attempt 1" turns her Squat 1 red, three reds, once', async () => {
    await db.delete(opsSettings);
    const m = await meet('test-answer');
    const bea = await lifter(m.id, 'Bea', 100);
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await spotTick(db, STAGING);
    const row = await spot(bea.id);
    expect(row.jobId).toBeTruthy();
    const [job] = await db.select().from(refereeJobs).where(eq(refereeJobs.id, row.jobId!));
    expect(job).toMatchObject({ kind: 'spot_check', lifterId: bea.id, testAnswers: 'spot_weight_1', status: 'waiting_frames' });
    // used up
    expect((await db.select().from(opsSettings)).find(s => s.key === TEST_ANSWERS_KEY)?.value ?? null).toBeNull();

    const sent = await framesJob(db, store, job.id, STAGING) as { clips: { label: string; start_ms: number | null; weight_ms: number | null; attempt_id: string }[]; upload_urls: string[] };
    expect(sent.clips).toHaveLength(9);
    expect(sent.clips[0]).toMatchObject({ label: 'Attempt 1: Squat 1 · 110 kg', start_ms: 1500, weight_ms: 3000 });
    expect(sent.clips[3].label).toMatch(/^Attempt 4: Bench press 1 · /);
    expect(sent.upload_urls).toHaveLength(18);

    await framesStarted(db, job.id);
    const frames = sent.clips.flatMap((c, i) => [0, 1].map(k => ({ n: i * 2 + k, t_ms: k ? 3000 : 1500, attempt_id: c.attempt_id })));
    for (const f of frames) store.objects.set(keys.spotFrame(job.id, f.n), 'jpeg');
    expect(await takeFrames(db, { job_id: job.id, ok: true, frames })).toMatchObject({ status: 200, ready: true });
    expect(await lease(db, 'spot-test', 4)).toContain(job.id);
    expect(await runJob(db, job.id, 'spot-test', { store, client: null, env: STAGING })).toBe('done');

    const a = await squat1(bea.id);
    expect(a).toMatchObject({ call: 'red', lights: ['red', 'red', 'red'], reason: 'weight_not_shown', spotChecked: true });
    expect((a.measures as { spot_check: { before: { call: string } } }).spot_check.before.call).toBe('white');
    expect(await db.select().from(reviews).where(eq(reviews.attemptId, a.id))).toMatchObject([{ kind: 'spot_check', byBot: true, reason: 'weight_not_shown' }]);
    expect((await spot(bea.id)).bot).toEqual({ outcome: 'problem', problems: [{ kind: 'weight_not_visible', attemptId: a.id }] });
    expect(await spotChecksDone(db, m.id)).toEqual({ done: true, waiting: 0 });
    // the other eight stay as they were
    const rest = (await db.select().from(attempts).where(eq(attempts.lifterId, bea.id))).filter(x => x.id !== a.id);
    expect(rest.every(x => x.call === 'white')).toBe(true);

    // her total page says so only when the red changed her total (Squat 1 isn't her best squat: no line)
    expect(await spotChangedLine(db, { ...bea, division: 'barbell' })).toBeNull();
    // the desk: no name, nine clips, the bot's line
    const desk = await spotDesk(db, STAGING, m.id);
    const mine = desk!.rows.find(r => r.lifterId === bea.id)!;
    expect(mine).toMatchObject({ group: 'Barbell · Open', botLine: 'Referee bot: weight not visible on Squat 1.', done: true });
    expect(mine.clips).toHaveLength(9);
    expect(mine.clips[0]).toMatchObject({ hud: 'SQUAT · 1', light: 'red' });
    expect(JSON.stringify(mine)).not.toContain('Bea');

    // a person's "Checked" puts it back; the board can then be final, and nothing changes after
    expect(await decideSpot(db, bea.id, null, { outcome: 'checked', problems: [] })).toBe('ok');
    const back = await squat1(bea.id);
    expect(back).toMatchObject({ call: 'white', lights: ['white', 'white', 'white'], reason: null });
    expect((back.measures as { spot_check: { undone?: string } }).spot_check.undone).toBeTruthy();
    await db.update(meets).set({ status: 'final' }).where(eq(meets.id, m.id));
    expect(await decideSpot(db, bea.id, null, { outcome: 'problem', problems: [{ kind: 'weight_not_visible', attemptId: a.id }] })).toBe('final');
  });

  it("one test answer sends one lifter to the bot, even when the desk's page and the worker's tick run at once (CI, Dec 3)", async () => {
    await db.delete(opsSettings);
    const m = await meet('test-answer-race');
    const ls = [await lifter(m.id, 'Rae', 140), await lifter(m.id, 'Sol', 130), await lifter(m.id, 'Tam', 120)];
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await Promise.all(Array.from({ length: 6 }, () => spotTick(db, STAGING)));
    const rows = await Promise.all(ls.map(l => spot(l.id)));
    expect(rows.every(Boolean)).toBe(true);
    expect(rows.filter(r => r.jobId)).toHaveLength(1);
    expect((await db.select().from(opsSettings)).find(s => s.key === TEST_ANSWERS_KEY)?.value ?? null).toBeNull();
  });

  it("the desk's tick takes the worker's lock: the test answer goes to the 1st place, however many look at once (CI, Dec 4)", async () => {
    await db.delete(opsSettings);
    const m = await meet('test-answer-first');
    const ls = [await lifter(m.id, 'Uma', 140), await lifter(m.id, 'Vi', 130), await lifter(m.id, 'Wren', 120)];
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    // while the worker’s tick holds the lock, the desk’s waits (two desks: the pool has four connections)
    let let_go!: () => void;
    const held = new Promise<void>(r => { let_go = r; });
    let locked!: () => void;
    const isLocked = new Promise<void>(r => { locked = r; });
    const worker = db.transaction(async tx => { await tx.execute(sql`select pg_advisory_xact_lock(${BOT_LOCK_KEY})`); locked(); await held; });
    await isLocked;
    let done = false;
    const desks = Promise.all(Array.from({ length: 2 }, () => spotTickLocked(db, STAGING))).then(() => { done = true; });
    await new Promise(r => setTimeout(r, 300));
    expect(done).toBe(false);
    expect(await spot(ls[0].id)).toBeUndefined();
    let_go();
    await worker; await desks;
    const rows = await Promise.all(ls.map(l => spot(l.id)));
    expect(rows.map(r => !!r?.jobId)).toEqual([true, false, false]);
  });

  it('taking the test answer: of ten callers at once, one gets it; a different answer is left alone; never on production', async () => {
    await db.delete(opsSettings);
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    const got = await Promise.all(Array.from({ length: 10 }, () => takeTestAnswer(db, 'spot_weight_1', STAGING)));
    expect(got.filter(Boolean)).toHaveLength(1);
    await setSetting(db, TEST_ANSWERS_KEY, 'errors_30m');
    expect(await takeTestAnswer(db, 'spot_weight_1', STAGING)).toBe(false);
    expect(await takeTestAnswer(db, 'errors_30m', { ...STAGING, RENDER_SERVICE_NAME: PRODUCTION_SERVICE })).toBe(false);
    expect((await db.select().from(opsSettings)).find(s => s.key === TEST_ANSWERS_KEY)?.value).toBe('errors_30m');
    await db.delete(opsSettings);
  });

  it("phase 5's done: her red bombs her out, the 4th moves in and gets a check, she stays on the desk, and Checked puts her back", async () => {
    await db.delete(opsSettings);
    const m = await meet('moves-in');
    const fi = await lifter(m.id, 'Fi', 200);
    // squat 1 is her only good squat, so its red leaves her with no total
    for (const n of [2, 3]) await db.update(attempts).set({ call: 'red', lights: ['red', 'red', 'red'] })
      .where(sql`${attempts.lifterId} = ${fi.id} and ${attempts.lift} = 'squat' and ${attempts.number} = ${n}`);
    const [gu, ha, iv] = [await lifter(m.id, 'Gu', 150), await lifter(m.id, 'Ha', 140), await lifter(m.id, 'Iv', 130)];
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await spotTick(db, STAGING);
    const row = await spot(fi.id);
    expect(row.jobId).toBeTruthy();
    expect(await spot(iv.id)).toBeUndefined();
    // the bot is off here: a person checks the other two
    for (const x of [gu, ha]) expect(await decideSpot(db, x.id, null, { outcome: 'checked', problems: [] })).toBe('ok');
    const s1 = await squat1(fi.id);
    await landSpot(db, row.jobId!, { outcome: 'problem', problems: [{ kind: 'weight_not_visible', attemptId: s1.id }] });
    expect(topThree(await meetLifters(db, m.id))).toEqual([gu.id, ha.id, iv.id]);
    await spotTick(db, STAGING);
    // B: the 4th is saved as checked at once
    expect(await spot(iv.id)).toMatchObject({ bot: NO_REFEREE_FINDING, person: null });

    const desk = (await spotDesk(db, STAGING, m.id))!;
    expect(desk.rows.map(r => r.lifterId)).toEqual([gu.id, ha.id, iv.id, fi.id]);
    expect(desk.rows[3]).toMatchObject({ place: 'No total', group: 'Barbell · Open', botLine: 'Referee bot: weight not visible on Squat 1.', done: true });
    expect(desk.toCheck).toBe(0); // B: nobody waits for a person

    expect(await decideSpot(db, fi.id, null, { outcome: 'checked', problems: [] })).toBe('ok');
    expect((await squat1(fi.id)).call).toBe('white');
    const after = (await spotDesk(db, STAGING, m.id))!;
    expect(after.rows.map(r => r.lifterId)).toEqual([fi.id, gu.id, ha.id]);
    expect(await spotChecksDone(db, m.id)).toEqual({ done: true, waiting: 0 });
  });

  it("the bot’s finding and its reds land together: while the red waits, nothing of the finding shows (staging, Dec 1)", async () => {
    // Staging's run at 2a1327f caught /referee/spot with the bot's line and squat 1's red, but her place still "1st · 580 kg".
    await db.delete(opsSettings);
    const m = await meet('lands-together');
    const jo = await lifter(m.id, 'Jo', 200);
    for (const n of [2, 3]) await db.update(attempts).set({ call: 'red', lights: ['red', 'red', 'red'] })
      .where(sql`${attempts.lifterId} = ${jo.id} and ${attempts.lift} = 'squat' and ${attempts.number} = ${n}`);
    for (const [name, base] of [['Ky', 150], ['Lu', 140], ['Mo', 130]] as const) await lifter(m.id, name, base);
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await spotTick(db, STAGING);
    const row = await spot(jo.id);
    const s1 = await squat1(jo.id);
    // another connection holds her squat 1, so the finding's red has to wait for it
    let release!: () => void, locked!: (pid: number) => void;
    const held = new Promise<void>(r => (release = r)), isLocked = new Promise<number>(r => (locked = r));
    const holder = db.transaction(async tx => {
      await tx.execute(sql`select id from attempts where id = ${s1.id} for update`);
      locked(Number((await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`))[0].pid));
      await held;
    });
    const pid = await isLocked;
    const landing = landSpot(db, row.jobId!, { outcome: 'problem', problems: [{ kind: 'weight_not_visible', attemptId: s1.id }] });
    await expect.poll(async () => Number((await db.execute<{ n: number }>(
      sql`select count(*)::int as n from pg_stat_activity where ${pid} = any(pg_blocking_pids(pid))`))[0].n), { timeout: 10_000 }).toBeGreaterThan(0);
    expect((await spot(jo.id)).bot).toBeNull();
    expect((await squat1(jo.id)).call).toBe('white');
    release();
    await holder;
    expect(await landing).toBe(true);
    expect((await spot(jo.id)).bot).toMatchObject({ outcome: 'problem' });
    expect((await squat1(jo.id)).call).toBe('red');
    const desk = (await spotDesk(db, STAGING, m.id))!;
    expect(desk.rows.find(r => r.lifterId === jo.id)).toMatchObject({ place: 'No total', botLine: 'Referee bot: weight not visible on Squat 1.' });
  });

  /** Her spot job with the test answer, frames in, leased to `worker`. */
  async function leasedSpotJob(lifterId: string, worker: string) {
    const row = await spot(lifterId);
    const sent = await framesJob(db, store, row.jobId!, STAGING) as { clips: { attempt_id: string }[] };
    await framesStarted(db, row.jobId!);
    const frames = sent.clips.flatMap((c, i) => [0, 1].map(k => ({ n: i * 2 + k, t_ms: k ? 3000 : 1500, attempt_id: c.attempt_id })));
    for (const f of frames) store.objects.set(keys.spotFrame(row.jobId!, f.n), 'jpeg');
    await takeFrames(db, { job_id: row.jobId!, ok: true, frames });
    expect(await lease(db, worker, 4)).toContain(row.jobId!);
    return row.jobId!;
  }

  it("NerdCider’s 5: the job is done only with its finding; if the finding can’t land, the job is tried again, never lost", async () => {
    await db.delete(opsSettings);
    const m = await meet('never-lost');
    const ru = await lifter(m.id, 'Ru', 100);
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await spotTick(db, STAGING);
    const jobId = await leasedSpotJob(ru.id, 'spot-a');
    // saving her finding fails once (a stand-in for anything that throws inside landSpot)
    await db.execute(sql.raw(`create or replace function spot_fail() returns trigger language plpgsql as $$ begin raise exception 'spot row unavailable'; end $$`));
    await db.execute(sql.raw(`create trigger spot_fail before update on spot_checks for each row when (new.lifter_id = '${ru.id}') execute function spot_fail()`));
    // drizzle wraps the database's error as "Failed query: ..." with the trigger's message in `cause`
    const thrown = await runJob(db, jobId, 'spot-a', { store, client: null, env: STAGING }).then(() => null, (e: Error & { cause?: Error }) => e);
    expect(`${thrown?.message} ${thrown?.cause?.message}`).toMatch(/spot row unavailable/);
    await db.execute(sql.raw('drop trigger spot_fail on spot_checks'));
    const [held] = await db.select().from(refereeJobs).where(eq(refereeJobs.id, jobId));
    expect(held).toMatchObject({ status: 'running', workerId: 'spot-a' });
    expect((await spot(ru.id)).bot).toBeNull();
    expect((await squat1(ru.id)).call).toBe('white');
    expect(await spotChecksDone(db, m.id)).toEqual({ done: false, waiting: 1 });

    // its lease runs out, the sweep puts it back, and the next worker lands it
    await db.update(refereeJobs).set({ leaseUntil: new Date(Date.now() - 1000) }).where(eq(refereeJobs.id, jobId));
    await sweep(db);
    expect((await db.select().from(refereeJobs).where(eq(refereeJobs.id, jobId)))[0]).toMatchObject({ status: 'ready', workerId: null });
    expect(await lease(db, 'spot-b', 4)).toContain(jobId);
    expect(await runJob(db, jobId, 'spot-b', { store, client: null, env: STAGING })).toBe('done');
    expect((await db.select().from(refereeJobs).where(eq(refereeJobs.id, jobId)))[0]).toMatchObject({ status: 'done', workerId: null });
    expect((await spot(ru.id)).bot).toMatchObject({ outcome: 'problem' });
    expect((await squat1(ru.id)).call).toBe('red');
    expect(await spotChecksDone(db, m.id)).toEqual({ done: true, waiting: 0 });
    // a worker whose lease was taken over lands nothing
    expect(await runJob(db, jobId, 'spot-a', { store, client: null, env: STAGING })).toBe('gone');
  });

  it("NerdCider’s 6: \"Checked\" undoes only the spot red; a referee’s later change of the lights stands", async () => {
    await db.delete(opsSettings);
    const m = await meet('referee-stands');
    const su = await lifter(m.id, 'Su', 100);
    await setSetting(db, TEST_ANSWERS_KEY, 'spot_weight_1');
    await spotTick(db, STAGING);
    const row = await spot(su.id);
    const s1 = await squat1(su.id);
    await db.update(attempts).set({ measures: { referee_bot: true } }).where(eq(attempts.id, s1.id));
    expect(await landSpot(db, row.jobId!, { outcome: 'problem', problems: [{ kind: 'weight_not_visible', attemptId: s1.id }] })).toBe(true);
    expect((await squat1(su.id)).call).toBe('red');

    // a referee changes the lights after the spot red: two whites
    const [ref] = await db.insert(lifters).values({ cardName: 'Spot referee', division: 'barbell', isReferee: true }).returning();
    expect((await changeLights(db, s1.id, ref.id, { lights: ['white', 'red', 'white'], reasons: [null, 'depth', null] })).status).toBe(200);
    const changed = await squat1(su.id);
    expect(changed).toMatchObject({ call: 'white', lights: ['white', 'red', 'white'], refereeId: ref.id });
    expect((changed.measures as { spot_check: { replaced?: string } }).spot_check.replaced).toBeTruthy();

    // "Checked" leaves the referee's lights: it puts back only a spot red still showing
    expect(await decideSpot(db, su.id, null, { outcome: 'checked', problems: [] })).toBe('ok');
    const after = await squat1(su.id);
    expect(after).toMatchObject({ call: 'white', lights: ['white', 'red', 'white'], refereeId: ref.id });
    expect((after.measures as { spot_check: { undone?: string } }).spot_check.undone).toBeUndefined();
    expect((await db.select().from(reviews).where(eq(reviews.attemptId, s1.id))).filter(r => r.kind === 'spot_check')).toHaveLength(1);

    // and "Checked" waits for her attempts while another connection holds them, then reads what it finds
    let release!: () => void, locked!: () => void;
    const held = new Promise<void>(r => (release = r)), isLocked = new Promise<void>(r => (locked = r));
    const holder = db.transaction(async tx => {
      await tx.execute(sql`select id from attempts where id = ${s1.id} for update`);
      locked();
      await held;
    });
    await isLocked;
    let landed = false;
    const deciding = decideSpot(db, su.id, null, { outcome: 'checked', problems: [] }).then(r => { landed = true; return r; });
    await new Promise(r => setTimeout(r, 300));
    expect(landed).toBe(false);
    release();
    await holder;
    expect(await deciding).toBe('ok');
    expect((await squat1(su.id)).lights).toEqual(['white', 'red', 'white']);
  });

  it('with the bot on and no key: doubt at once, which counts as checked and changes nothing', async () => {
    const m = await meet('no-key');
    const cy = await lifter(m.id, 'Cy', 100);
    await spotTick(db, { REFEREE_BOT: 'on' });
    const row = await spot(cy.id);
    expect(row.bot).toEqual({ outcome: 'doubt', problems: [] });
    const [job] = await db.select().from(refereeJobs).where(eq(refereeJobs.id, row.jobId!));
    expect(job).toMatchObject({ status: 'doubt', doubtReason: 'no_key' });
    expect((await squat1(cy.id)).call).toBe('white');
    expect(await spotChecksDone(db, m.id)).toEqual({ done: true, waiting: 0 });
  });

  it("a person’s Problem reds the attempt; an attempt already red stays red; 'not the same lifter' shows on /ops only", async () => {
    const m = await meet('person');
    const di = await lifter(m.id, 'Di', 100);
    await spotTick(db, STAGING);
    const a = await squat1(di.id);
    const dl3 = (await db.select().from(attempts).where(eq(attempts.lifterId, di.id))).find(x => x.lift === 'deadlift' && x.number === 3)!;
    await db.update(attempts).set({ call: 'red', lights: ['red', 'red', 'white'], reason: 'no_lockout' }).where(eq(attempts.id, dl3.id));
    await decideSpot(db, di.id, null, { outcome: 'problem', problems: [
      { kind: 'weight_not_visible', attemptId: a.id }, { kind: 'weight_not_visible', attemptId: dl3.id }, { kind: 'not_same_lifter' },
    ] });
    expect(await squat1(di.id)).toMatchObject({ call: 'red', reason: 'weight_not_shown' });
    // all three squats red (the deadlift 3 was red already): no squat counts, she bombs out, and the page says why
    for (const n of [2, 3]) {
      const sq = (await db.select().from(attempts).where(eq(attempts.lifterId, di.id))).find(x => x.lift === 'squat' && x.number === n)!;
      await decideSpot(db, di.id, null, { outcome: 'problem', problems: [
        { kind: 'weight_not_visible', attemptId: a.id }, { kind: 'weight_not_visible', attemptId: sq.id }, { kind: 'not_same_lifter' },
      ] });
    }
    expect(await spotChangedLine(db, { ...di, division: 'barbell' })).toBe('A spot check found a problem with your Squat 1, so your total changed.')
    expect((await db.select().from(attempts).where(eq(attempts.id, dl3.id)))[0]).toMatchObject({ lights: ['red', 'red', 'white'], reason: 'no_lockout' });
    expect(await notSameLifter(db, m.id)).toEqual([{ id: di.id, name: 'Di' }]);
    // 5.31: the final board's line for a person's check; a doubt gets none
    const ed = await lifter(m.id, 'Ed', 60);
    await db.update(spotChecks).set({ bot: { outcome: 'doubt', problems: [] } }).where(eq(spotChecks.lifterId, ed.id));
    await spotTick(db, STAGING);
    await db.update(spotChecks).set({ bot: { outcome: 'doubt', problems: [] } }).where(eq(spotChecks.lifterId, ed.id));
    const lines = await resultsLines(db, m.id, await meetLifters(db, m.id));
    // B: no "Checked by" line at all, a person's check included (5.31)
    expect(lines[di.id]).toBeUndefined();
    expect(lines[ed.id]).toBeUndefined();
  });
});
