// Me / Settings on the server (plan 5.22): one save changes only what's sent and refuses anything
// out of range; division switches until week 8 and moves her flight; units only before she logs a
// set; "Delete my videos" (3.10) empties her prefixes and blanks the keys; "Delete my account"
// leaves "A lifter" on the board and nothing she wrote.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, flights, judgedSets, lifters, meets, sessions } from '../../web/db/schema';
import { canSwitchDivision, deleteAccount, deleteVideos, newCornerLink, saveSettings, type VideoStore } from '../../web/lib/settings';
import { freshDb, URL_ } from './setup';

// Thursday Dec 3, 2026: week 1 of a block that started Monday Nov 30
const NOW = new Date('2026-12-03T20:00:00Z');

class FakeStore implements VideoStore {
  keys = new Set<string>();
  removed: string[] = [];
  async list(prefix: string) { return [...this.keys].filter(k => k.startsWith(prefix)); }
  async remove(key: string) { this.keys.delete(key); this.removed.push(key); }
}

describe.skipIf(!URL_)('me / settings', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  async function lifter(extra: Partial<typeof lifters.$inferInsert> = {}) {
    const [m] = await db.insert(meets).values({
      slug: `m-${randomBytes(4).toString('hex')}`, name: 'Winter 2027', kind: 'real', status: 'open',
      opensAt: new Date('2027-02-26T11:00:00Z'), closesAt: new Date('2027-02-27T23:00:00Z'),
    }).returning();
    const [f] = await db.insert(flights).values({ meetId: m.id, division: 'barbell', number: 1, blockStart: '2026-11-30' }).returning();
    const [l] = await db.insert(lifters).values({
      cardName: 'Dana Ruiz', division: 'barbell', meetId: m.id, flightId: f.id, blockStart: '2026-11-30',
      barWeight: 45, sayIt: 'DAH-nah', hometown: 'Tucson', whyLine: 'For my kids', cornerToken: `c-${randomBytes(6).toString('hex')}`,
      ...extra,
    }).returning();
    return { m, f, l };
  }

  it('saves only what’s sent, cleaned up, and refuses anything out of range with its field', async () => {
    const { l } = await lifter();
    const r = await saveSettings(db, l, { card_name: '  Dana   R. ', hometown: 'x'.repeat(60), session_days: [5, 0, 2], motion: 'off', theme: 'lights_down', sound: false, reminders: false, clip_visibility: 'flight' }, NOW);
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.lifter).toMatchObject({ cardName: 'Dana R.', sayIt: 'DAH-nah', whyLine: 'For my kids', motion: 'off', theme: 'lights_down', sound: false, reminders: false, clipVisibility: 'flight' });
    expect(r.lifter.hometown).toHaveLength(40);
    expect(r.lifter.sessionDays).toEqual([2, 5, 0]); // Monday first: Tue, Fri, Sun
    const bad = async (patch: Parameters<typeof saveSettings>[2]) => saveSettings(db, r.lifter, patch, NOW);
    expect(await bad({ card_name: ' a ' })).toMatchObject({ status: 400, field: 'card_name' });
    expect(await bad({ session_days: [1, 1, 3] })).toMatchObject({ status: 400, field: 'session_days' });
    expect(await bad({ session_days: [1, 3] })).toMatchObject({ status: 400, field: 'session_days' });
    expect(await bad({ session_days: [1, 3, 7] })).toMatchObject({ status: 400, field: 'session_days' });
    expect(await bad({ motion: 'fast' })).toMatchObject({ status: 400, field: 'motion' });
    expect(await bad({ theme: 'dark' })).toMatchObject({ status: 400, field: 'theme' });
    expect(await bad({ clip_visibility: 'everyone' })).toMatchObject({ status: 400, field: 'clip_visibility' });
    expect(await bad({ bar_weight: 50 })).toMatchObject({ status: 400, field: 'bar_weight' });
    expect(await bad({ sound: 'yes' as unknown as boolean })).toMatchObject({ status: 400, field: 'sound' });
    expect(await bad({ units: 'st' })).toMatchObject({ status: 400, field: 'units' });
    const [row] = await db.select().from(lifters).where(eq(lifters.id, l.id));
    expect(row.cardName).toBe('Dana R.'); // nothing refused was saved
  });

  it('division: switches until week 8, moving her to that division’s flight; never from week 8', async () => {
    const { l, m } = await lifter();
    const r = await saveSettings(db, l, { division: 'home', home_weights: ['15:pair', '25:bell', '15:pair'] }, NOW);
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.lifter.division).toBe('home');
    expect(r.lifter.homeWeights).toEqual([{ weight: 15, kind: 'pair' }, { weight: 25, kind: 'bell' }]);
    expect(r.lifter.flightId).not.toBe(l.flightId);
    const [f] = await db.select().from(flights).where(eq(flights.id, r.lifter.flightId!));
    expect(f).toMatchObject({ meetId: m.id, division: 'home', blockStart: '2026-11-30' });
    expect(await saveSettings(db, r.lifter, { home_weights: ['13:pair'] }, NOW)).toMatchObject({ status: 400, field: 'home_weights' });
    // week 8 starts Monday Jan 18, 2027
    expect(canSwitchDivision(l, new Date('2027-01-17T20:00:00Z'))).toBe(true);
    expect(canSwitchDivision(l, new Date('2027-01-18T20:00:00Z'))).toBe(false);
    expect(await saveSettings(db, r.lifter, { division: 'barbell' }, new Date('2027-01-18T20:00:00Z'))).toMatchObject({ status: 409, field: 'division' });
  });

  it('units: switch (with the bar) only before she logs a set', async () => {
    const { l } = await lifter();
    const r = await saveSettings(db, l, { units: 'kg' }, NOW);
    expect(r).toMatchObject({ status: 200, lifter: { units: 'kg', barWeight: 20 } });
    if (r.status !== 200) return;
    await db.insert(sessions).values({ lifterId: l.id, week: 1, day: 'A', startedAt: NOW });
    expect(await saveSettings(db, r.lifter, { units: 'lb' }, NOW)).toMatchObject({ status: 409, field: 'units' });
    expect(await saveSettings(db, r.lifter, { units: 'kg', hometown: 'Mesa' }, NOW)).toMatchObject({ status: 200, lifter: { hometown: 'Mesa' } });
  });

  it('a new corner link: the old one stops working', async () => {
    const { l } = await lifter();
    const t = await newCornerLink(db, l.id);
    expect(t).not.toBe(l.cornerToken);
    const [row] = await db.select().from(lifters).where(eq(lifters.id, l.id));
    expect(row.cornerToken).toBe(t);
  });

  it('“Delete my videos”: everything under her prefixes goes, the keys are blanked, lights and numbers stay; nobody else’s', async () => {
    const { l, m } = await lifter();
    const { l: other } = await lifter();
    const [a] = await db.insert(attempts).values({ lifterId: l.id, meetId: m.id, lift: 'squat', number: 1, weight: 100, status: 'judged', call: 'white', videoKey: `meet/${m.id}/${l.id}/squat-1.webm`, clipKey: `clips/x.mp4`, clipStatus: 'ready' } as typeof attempts.$inferInsert).returning();
    const [j] = await db.insert(judgedSets).values({ lifterId: l.id, movement: 'squat', reps: 5, lights: [], allWhite: true, clipKey: `training/${l.id}/js-clip.mp4` } as typeof judgedSets.$inferInsert).returning();
    const store = new FakeStore();
    for (const k of [`training/${l.id}/s1.webm`, `training/${l.id}/js-clip.mp4`, `meet/${m.id}/${l.id}/squat-1.webm`, `clips/${a.id}.mp4`, 'clips/x.mp4',
      `training/${other.id}/s1.webm`, `meet/${m.id}/${other.id}/squat-1.webm`]) store.keys.add(k);
    const n = await deleteVideos(db, store, l.id);
    expect(n).toBe(5);
    expect([...store.keys].sort()).toEqual([`meet/${m.id}/${other.id}/squat-1.webm`, `training/${other.id}/s1.webm`]);
    const [a2] = await db.select().from(attempts).where(eq(attempts.id, a.id));
    expect(a2).toMatchObject({ videoKey: null, clipKey: null, clipStatus: null, call: 'white', weight: 100 });
    const [j2] = await db.select().from(judgedSets).where(eq(judgedSets.id, j.id));
    expect(j2.clipKey).toBeNull();
  });

  it('“Delete my account”: “A lifter” on the board, her words and links gone, her lights kept', async () => {
    const { l, m } = await lifter({ email: 'dana@example.com', cardToken: `k-${randomBytes(6).toString('hex')}` });
    await db.insert(attempts).values({ lifterId: l.id, meetId: m.id, lift: 'squat', number: 1, weight: 100, status: 'judged', call: 'white' } as typeof attempts.$inferInsert);
    const store = new FakeStore();
    store.keys.add(`training/${l.id}/s1.webm`);
    await deleteAccount(db, store, l.id, NOW);
    expect(store.keys.size).toBe(0);
    const [row] = await db.select().from(lifters).where(eq(lifters.id, l.id));
    expect(row).toMatchObject({ cardName: 'A lifter', sayIt: '', hometown: '', whyLine: '', email: null, cornerToken: null, cardToken: null, reminders: false });
    expect(row.deletedAt).toEqual(NOW);
    expect(await db.select().from(attempts).where(eq(attempts.lifterId, l.id))).toHaveLength(1);
  });
});
