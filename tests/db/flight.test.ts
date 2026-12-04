// /flight on the server (plan 5.21): who's in her flight, this week's dots, Cheer on a flightmate's
// session finished today, once, never her own, only her flight's; and "CHEERS FOR YOU".
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { cheers, flights, lifters, meets, sessions } from '../../web/db/schema';
import { cheersForYou, flightPage, sendSessionCheer } from '../../web/lib/flight';
import { freshDb, URL_ } from './setup';

// Thursday Dec 3, 2026, 3 pm Eastern
const NOW = new Date('2026-12-03T20:00:00Z');

describe.skipIf(!URL_)('the flight page', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  async function flight() {
    const [m] = await db.insert(meets).values({
      slug: `m-${randomBytes(4).toString('hex')}`, name: 'Winter 2027', kind: 'real', status: 'open',
      opensAt: new Date('2027-02-26T11:00:00Z'), closesAt: new Date('2027-02-27T23:00:00Z'),
    }).returning();
    const [f] = await db.insert(flights).values({ meetId: m.id, division: 'barbell', number: 7, blockStart: '2026-11-30' }).returning();
    const [g] = await db.insert(flights).values({ meetId: m.id, division: 'barbell', number: 8, blockStart: '2026-11-30' }).returning();
    const add = async (cardName: string, flightId: string, ageGroup: string | null = null, joinedAt = new Date()) =>
      (await db.insert(lifters).values({ cardName, division: 'barbell', meetId: m.id, flightId, blockStart: '2026-11-30', ageGroup, joinedAt }).returning())[0];
    const me = await add('Dana Ruiz', f.id, '40–44', new Date('2026-11-29T10:00:00Z'));
    const ada = await add('Ada Lin', f.id, '35–39', new Date('2026-11-29T11:00:00Z'));
    const bea = await add('Bea', f.id, null, new Date('2026-11-29T12:00:00Z'));
    const rhea = await add('Rhea', g.id);
    const done = async (lifterId: string, day: 'A' | 'B' | 'C', doneAt: Date | null) =>
      (await db.insert(sessions).values({ lifterId, week: 1, day, doneAt }).returning())[0];
    return { m, f, g, me, ada, bea, rhea, done };
  }

  it('lists her flight in join order with initials, age group and this week’s dots; Cheer only on today’s finishers', async () => {
    const { me, ada, bea, done } = await flight();
    await done(ada.id, 'A', new Date('2026-11-30T15:00:00Z')); // Monday
    const today = await done(ada.id, 'B', new Date('2026-12-03T14:00:00Z')); // today, 9 am Eastern
    await done(bea.id, 'A', new Date('2026-12-01T04:30:00Z')); // Monday 11:30 pm Eastern: not today
    await done(me.id, 'A', new Date('2026-12-03T13:00:00Z')); // her own: no Cheer
    const p = await flightPage(db, me, 1, { weekend: false, meetWeek: false }, NOW);
    expect(p).toMatchObject({ number: 7, division: 'barbell', started: '2026-11-30', demo: false });
    expect(p.mates.map(m => [m.name, m.initials, m.ageGroup, m.you, m.done.map(Number).join('')])).toEqual([
      ['Dana', 'DR', '40–44', true, '100'],
      ['Ada', 'AL', '35–39', false, '110'],
      ['Bea', 'B', null, false, '100'],
    ]);
    expect(p.mates.map(m => m.cheerSession)).toEqual([null, today.id, null]);
    expect(p.mates.every(m => m.nine === null)).toBe(true);
  });

  it('a session cheer: a flightmate’s session done today, once; never her own, another flight’s, or yesterday’s', async () => {
    const { me, ada, bea, rhea, done } = await flight();
    const s = await done(ada.id, 'A', new Date('2026-12-03T14:00:00Z'));
    const old = await done(bea.id, 'A', new Date('2026-12-02T14:00:00Z'));
    const open = await done(bea.id, 'B', null);
    const mine = await done(me.id, 'A', new Date('2026-12-03T13:00:00Z'));
    const from = (x: typeof me) => ({ id: x.id, cardName: x.cardName, flightId: x.flightId, isDemo: false });
    expect((await sendSessionCheer(db, from(me), { session_id: s.id, kind: 'boo' }, NOW)).status).toBe(400);
    expect((await sendSessionCheer(db, from(rhea), { session_id: s.id, kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, from(me), { session_id: mine.id, kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, from(me), { session_id: old.id, kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, from(me), { session_id: open.id, kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, from(me), { session_id: 'not-a-uuid', kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, from(me), { session_id: 'demo-1', kind: 'strong' }, NOW)).status).toBe(404);
    expect((await sendSessionCheer(db, { ...from(me), isDemo: true }, { session_id: 'demo-1', kind: 'strong' }, NOW)).status).toBe(200);
    expect((await sendSessionCheer(db, from(me), { session_id: s.id, kind: 'strong' }, NOW)).status).toBe(200);
    expect((await sendSessionCheer(db, from(me), { session_id: s.id, kind: 'got_this' }, NOW)).status).toBe(409);
    // a deleted flightmate's session can't be cheered
    await db.update(lifters).set({ deletedAt: NOW }).where(eq(lifters.id, bea.id));
    const gone = await done(bea.id, 'C', new Date('2026-12-03T15:00:00Z'));
    expect((await sendSessionCheer(db, from(me), { session_id: gone.id, kind: 'strong' }, NOW)).status).toBe(404);
    const kept = await db.select().from(cheers).where(eq(cheers.toLifterId, ada.id));
    expect(kept.map(c => [c.fromLifterId, c.kind, c.sessionId, c.attemptId])).toEqual([[me.id, 'strong', s.id, null]]);
    // the page shows it as sent
    const p = await flightPage(db, me, 1, { weekend: false, meetWeek: false }, NOW);
    expect(p.mates.find(m => m.id === ada.id)).toMatchObject({ cheerSession: s.id, cheered: 'strong' });
    expect(p.mates.map(m => m.name)).not.toContain('Bea'); // deleted: off the list
  });

  it('CHEERS FOR YOU: session cheers only, newest first, at most 10, none from deleted accounts', async () => {
    const { me, ada, bea, done } = await flight();
    const s1 = await done(me.id, 'A', new Date('2026-11-30T15:00:00Z'));
    const s2 = await done(me.id, 'B', new Date('2026-12-02T15:00:00Z'));
    await db.insert(cheers).values({ kind: 'strong', fromLifterId: ada.id, toLifterId: me.id, sessionId: s1.id, createdAt: new Date('2026-11-30T16:00:00Z') });
    await db.insert(cheers).values({ kind: 'see_you', fromLifterId: ada.id, toLifterId: me.id, sessionId: s2.id, createdAt: new Date('2026-12-02T16:00:00Z') });
    await db.insert(cheers).values({ kind: 'got_this', fromLifterId: bea.id, toLifterId: me.id, sessionId: s2.id, createdAt: new Date('2026-12-02T17:00:00Z') });
    expect((await cheersForYou(db, me.id)).map(c => `${c.name} ${c.kind}`)).toEqual(['Bea got_this', 'Ada see_you', 'Ada strong']);
    expect(await cheersForYou(db, me.id, 2)).toHaveLength(2);
    await db.update(lifters).set({ deletedAt: NOW }).where(eq(lifters.id, bea.id));
    expect((await cheersForYou(db, me.id)).map(c => c.name)).toEqual(['Ada', 'Ada']);
  });

  it('a demo lifter gets the made-up Flight 12 plus herself, and nothing is saved', async () => {
    const [l] = await db.insert(lifters).values({ cardName: 'Jo', division: 'home', isDemo: true, blockStart: '2026-11-30' }).returning();
    const p = await flightPage(db, l, 1, { weekend: false, meetWeek: false }, NOW);
    expect(p).toMatchObject({ number: 12, demo: true, division: 'home', cheers: [] });
    expect(p.mates).toHaveLength(7);
    expect(p.mates.at(-1)).toMatchObject({ name: 'Jo', you: true, cheerSession: null });
    expect(p.mates.slice(0, 6).every(m => m.id.startsWith('demo-'))).toBe(true);
  });
});
