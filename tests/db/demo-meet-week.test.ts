// The demo's meet week (Playner, Dec 4: the demo jumps to week 12, so its meet week page and openers
// show too). Her "weekend" is the Saturday of her own week 12; she has no flight.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { lifters } from '../../web/db/schema';
import { startDemo } from '../../web/lib/demo';
import { meetWeekPlace } from '../../web/lib/meet-week';
import { freshDb, URL_ } from './setup';

const NOW = new Date('2026-11-09T17:00:00Z'); // Monday noon Eastern

describe.skipIf(!URL_)('a demo lifter’s meet week', () => {
  let db: Db; let drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(3)); });
  afterAll(async () => { await drop?.(); });

  it('shows in her week 12, with her openers and no flight, and not in week 11', async () => {
    const { lifter } = await startDemo(db, { division: 'barbell' });
    const row = async (blockStart: string) => {
      await db.update(lifters).set({ blockStart }).where(eq(lifters.id, lifter.id));
      return (await db.select().from(lifters).where(eq(lifters.id, lifter.id)))[0];
    };
    const p = await meetWeekPlace(db, await row('2026-08-24'), NOW); // NOW is week 12's Monday
    expect(p.kind).toBe('week');
    if (p.kind !== 'week') return;
    expect(p.view.flight).toBeNull();
    expect(p.view.openers.length).toBeGreaterThan(0);
    // landed on week 12's Sunday by a jump: still her meet week
    expect((await meetWeekPlace(db, await row('2026-08-24'), new Date('2026-11-15T17:00:00Z'))).kind).toBe('week');
    expect((await meetWeekPlace(db, await row('2026-08-31'), NOW)).kind).toBe('not-yet'); // week 11
  });
});
