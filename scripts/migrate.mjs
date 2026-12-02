// Runs web/db/migrations/ on DATABASE_URL, in DB_SCHEMA (default "public"), and seeds the real meets, before the
// web service starts (Render's free web services have no pre-deploy step).
// Without DATABASE_URL it does nothing, so a build with no database still starts.
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

export async function runMigrations(url, schema = 'public') {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error(`bad DB_SCHEMA: ${schema}`);
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
  try {
    await sql.unsafe(`create schema if not exists "${schema}"`);
    await migrate(drizzle(sql), {
      migrationsFolder: fileURLToPath(new URL('../web/db/migrations', import.meta.url)),
      migrationsSchema: schema === 'public' ? 'drizzle' : `drizzle_${schema}`,
    });
  } finally {
    await sql.end();
  }
}

/** The real meets (plan 3.2, item 76) as rows, before anyone signs in: Winter and Spring 2027 from
 *  web/db/real-meets.json, with the cutoff (opens − 72 h, 5.23) and clip deadline (closes + 6 h, item 86)
 *  that web/lib/next-block.ts's ensureRealMeets gives them. Adds what's missing, fills a date a row lacks,
 *  and never moves a date already set (Walker's #spring-date answer is a change to the row). */
export async function seedRealMeets(url, schema = 'public') {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error(`bad DB_SCHEMA: ${schema}`);
  const rows = JSON.parse(readFileSync(new URL('../web/db/real-meets.json', import.meta.url), 'utf8'));
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { search_path: schema } });
  try {
    for (const m of rows) {
      const cutoff = new Date(Date.parse(m.opensAt) - 72 * 3_600_000);
      const clipDeadline = new Date(Date.parse(m.closesAt) + 6 * 3_600_000);
      await sql`insert into meets (slug, name, kind, status, opens_at, closes_at, live_at, block_starts_on, flight_hour_cutoff_at, clip_deadline_at)
        values (${m.slug}, ${m.name}, 'real', 'upcoming', ${new Date(m.opensAt)}, ${new Date(m.closesAt)}, ${new Date(m.liveAt)},
                ${m.blockStartsOn}, ${cutoff}, ${clipDeadline})
        on conflict (slug) do nothing`;
      await sql`update meets set
          opens_at = coalesce(opens_at, ${new Date(m.opensAt)}),
          closes_at = coalesce(closes_at, ${new Date(m.closesAt)}),
          live_at = coalesce(live_at, ${new Date(m.liveAt)}),
          clip_deadline_at = coalesce(clip_deadline_at, ${clipDeadline}),
          block_starts_on = coalesce(block_starts_on, ${m.blockStartsOn}),
          flight_hour_cutoff_at = coalesce(flight_hour_cutoff_at, ${cutoff})
        where slug = ${m.slug}`;
    }
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log(JSON.stringify({ msg: 'migrate: no DATABASE_URL, skipped' }));
  } else {
    const t0 = Date.now();
    await runMigrations(url, process.env.DB_SCHEMA || 'public');
    await seedRealMeets(url, process.env.DB_SCHEMA || 'public');
    console.log(JSON.stringify({ msg: 'migrate: done, real meets seeded', schema: process.env.DB_SCHEMA || 'public', ms: Date.now() - t0 }));
  }
}
