// Item 76: the closed page's next block date (5.24) comes from the next real meet whose block hasn't
// started, so Walker's #spring-date answer is a change to a row.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { meets } from '../../web/db/schema';
import { ensureRealMeets, nextBlockStarts } from '../../web/lib/next-block';
import { seedRealMeets } from '../../scripts/migrate.mjs';
import { freshDb, URL_ } from './setup';

describe.skipIf(!URL_)('the next block', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(2)); });
  afterAll(async () => drop?.());

  it('with no real meet ahead, "soon"', async () => {
    expect(await nextBlockStarts(db, new Date('2026-11-09T12:00:00Z'))).toBe('soon');
  });

  it('seeds Winter and Spring 2027 once, and gives an existing Winter row its block date without moving a set one', async () => {
    await db.insert(meets).values({ slug: 'winter-2027', name: 'Winter 2027', kind: 'real' });
    await ensureRealMeets(db);
    await ensureRealMeets(db);
    const rows = await db.select().from(meets);
    expect(rows.map(r => [r.slug, r.blockStartsOn]).sort()).toEqual([['spring-2027', '2027-03-01'], ['winter-2027', '2026-12-07']]);
    const spring = rows.find(r => r.slug === 'spring-2027')!;
    expect([spring.kind, spring.status, spring.opensAt?.toISOString(), spring.closesAt?.toISOString(), spring.liveAt?.toISOString()])
      .toEqual(['real', 'upcoming', '2027-05-21T10:00:00.000Z', '2027-05-22T22:00:00.000Z', '2027-05-23T00:00:00.000Z']);
    // Walker picks another date: the row changes, and a later seed leaves it
    await db.update(meets).set({ blockStartsOn: '2027-03-08' }).where(eq(meets.slug, 'spring-2027'));
    await ensureRealMeets(db);
    expect((await db.select().from(meets).where(eq(meets.slug, 'spring-2027')))[0].blockStartsOn).toBe('2027-03-08');
    await db.update(meets).set({ blockStartsOn: '2027-03-01' }).where(eq(meets.slug, 'spring-2027'));
  });

  it("reads the next block that hasn't started, Eastern: Winter's before Dec 7, Spring's after, then soon", async () => {
    expect(await nextBlockStarts(db, new Date('2026-11-09T12:00:00Z'))).toBe('Monday, December 7');
    expect(await nextBlockStarts(db, new Date('2026-12-07T04:00:00Z'))).toBe('Monday, December 7'); // 11 pm Dec 6 Eastern
    expect(await nextBlockStarts(db, new Date('2027-02-28T12:00:00Z'))).toBe('Monday, March 1');
    expect(await nextBlockStarts(db, new Date('2027-03-01T12:00:00Z'))).toBe('soon');
  });

  it('a demo or sample meet never gives the date', async () => {
    await db.insert(meets).values({ slug: 'x-demo', name: 'Demo', kind: 'demo', blockStartsOn: '2027-04-05' });
    expect(await nextBlockStarts(db, new Date('2027-03-02T12:00:00Z'))).toBe('soon');
  });
});

// plan 3.2 (approved Dec 1, after NerdCider's note on 2f1db34): the deploy's migrate step writes the real
// meets, so production's /live shows Soo's countdown before anyone signs in.
describe.skipIf(!URL_)("the deploy's seed of the real meets", () => {
  const cols = (r: typeof meets.$inferSelect) => [r.slug, r.name, r.kind, r.status, r.opensAt?.toISOString(), r.closesAt?.toISOString(),
    r.liveAt?.toISOString(), r.blockStartsOn, r.flightHourCutoffAt?.toISOString(), r.clipDeadlineAt?.toISOString()];

  it('writes the same rows ensureRealMeets does, twice without a second copy', async () => {
    const a = await freshDb(2), b = await freshDb(2);
    try {
      await seedRealMeets(URL_!, a.schema);
      await seedRealMeets(URL_!, a.schema);
      await ensureRealMeets(b.db);
      const seeded = (await a.db.select().from(meets)).map(cols).sort();
      expect(seeded).toEqual((await b.db.select().from(meets)).map(cols).sort());
      expect(seeded).toEqual([
        ['spring-2027', 'Spring 2027', 'real', 'upcoming', '2027-05-21T10:00:00.000Z', '2027-05-22T22:00:00.000Z', '2027-05-23T00:00:00.000Z',
          '2027-03-01', '2027-05-18T10:00:00.000Z', '2027-05-23T04:00:00.000Z'],
        ['winter-2027', 'Winter 2027', 'real', 'upcoming', '2027-02-26T11:00:00.000Z', '2027-02-27T23:00:00.000Z', '2027-02-28T01:00:00.000Z',
          '2026-12-07', '2027-02-23T11:00:00.000Z', '2027-02-28T05:00:00.000Z'],
      ]);
      expect(await nextBlockStarts(a.db, new Date('2026-12-02T12:00:00Z'))).toBe('Monday, December 7');
    } finally { await a.drop(); await b.drop(); }
  });

  it("fills a date an existing row lacks and never moves one that's set", async () => {
    const a = await freshDb(2);
    try {
      await a.db.insert(meets).values({ slug: 'winter-2027', name: 'Winter 2027', kind: 'real' });
      await a.db.insert(meets).values({ slug: 'spring-2027', name: 'Spring 2027', kind: 'real', blockStartsOn: '2027-03-08' });
      await seedRealMeets(URL_!, a.schema);
      const rows = await a.db.select().from(meets);
      const w = rows.find(r => r.slug === 'winter-2027')!, sp = rows.find(r => r.slug === 'spring-2027')!;
      expect([rows.length, w.blockStartsOn, sp.blockStartsOn]).toEqual([2, '2026-12-07', '2027-03-08']);
      // a cutoff and deadline it lacked come from opens/closes in the seed, not from the row
      expect([w.flightHourCutoffAt?.toISOString(), w.clipDeadlineAt?.toISOString()]).toEqual(['2027-02-23T11:00:00.000Z', '2027-02-28T05:00:00.000Z']);
    } finally { await a.drop(); }
  });

  it('a part-made Winter row with no opens_at, closes_at or live_at gets all three (3.2, Dec 2); a set one stays', async () => {
    const a = await freshDb(2), b = await freshDb(2);
    try {
      await a.db.insert(meets).values({ slug: 'winter-2027', name: 'Winter 2027', kind: 'real', blockStartsOn: '2026-12-07' });
      const springOpens = new Date('2027-05-28T10:00:00Z');
      await a.db.insert(meets).values({ slug: 'spring-2027', name: 'Spring 2027', kind: 'real', opensAt: springOpens });
      await b.db.insert(meets).values({ slug: 'winter-2027', name: 'Winter 2027', kind: 'real', blockStartsOn: '2026-12-07' });
      await seedRealMeets(URL_!, a.schema);
      await seedRealMeets(URL_!, a.schema);
      await ensureRealMeets(b.db);
      for (const d of [a.db, b.db]) {
        const [w] = await d.select().from(meets).where(eq(meets.slug, 'winter-2027'));
        expect([w.opensAt?.toISOString(), w.closesAt?.toISOString(), w.liveAt?.toISOString()])
          .toEqual(['2027-02-26T11:00:00.000Z', '2027-02-27T23:00:00.000Z', '2027-02-28T01:00:00.000Z']);
        expect([w.flightHourCutoffAt?.toISOString(), w.clipDeadlineAt?.toISOString()]).toEqual(['2027-02-23T11:00:00.000Z', '2027-02-28T05:00:00.000Z']);
      }
      const [sp] = await a.db.select().from(meets).where(eq(meets.slug, 'spring-2027'));
      expect(sp.opensAt?.toISOString()).toBe(springOpens.toISOString());
      expect(sp.closesAt?.toISOString()).toBe('2027-05-22T22:00:00.000Z');
    } finally { await a.drop(); await b.drop(); }
  });
});
