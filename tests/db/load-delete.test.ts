// Phase 9 (ruled Dec 3, gap 16): after the window, the run's load lifters leave staging, with every row of theirs,
// and nobody else does. The script refuses any schema but staging's.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, lifters } from '../../web/db/schema';
import { startDemo } from '../../web/lib/demo';
import { deleteLoadLifters, deleteSchema } from '../../load/delete-lifters.mjs';
import { runPattern } from '../../load/helpers.mjs';
import { freshDb, URL_ } from './setup';

describe('the load lifters delete script', () => {
  it("refuses any schema but staging's", () => {
    expect(deleteSchema({})).toBe('staging');
    expect(deleteSchema({ DB_SCHEMA: 'staging' })).toBe('staging');
    expect(() => deleteSchema({ DB_SCHEMA: 'public' })).toThrow(/refusing/);
  });
});

describe.skipIf(!URL_)('the load lifters delete script, on a database', () => {
  let db: Db, schema: string, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, schema, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  it("deletes the run's demo lifters and their rows, and nobody else", async () => {
    const run = 'r20261204a';
    const mine = [];
    for (const name of [`Load ${run} steady 1`, `Load ${run} burst 2`]) mine.push((await startDemo(db, { cardName: name, division: 'barbell' })).lifter.id);
    const other = (await startDemo(db, { cardName: 'Ana', division: 'barbell' })).lifter.id;
    const otherRun = (await startDemo(db, { cardName: 'Load r20261203z steady 1', division: 'barbell' })).lifter.id;
    const sql = postgres(URL_!, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
    try {
      expect(await deleteLoadLifters(sql, runPattern(run), true)).toMatchObject({ load_lifters: 2, deleted: 0 });
      expect(await deleteLoadLifters(sql, runPattern(run))).toMatchObject({ load_lifters: 2, deleted: 2 });
      expect(await deleteLoadLifters(sql, runPattern(run))).toEqual({ load_lifters: 0 });
    } finally { await sql.end(); }
    for (const id of mine) {
      expect(await db.select().from(lifters).where(eq(lifters.id, id))).toHaveLength(0);
      expect(await db.select().from(attempts).where(eq(attempts.lifterId, id))).toHaveLength(0);
    }
    for (const id of [other, otherRun]) expect(await db.select().from(lifters).where(eq(lifters.id, id))).toHaveLength(1);
  });
});
