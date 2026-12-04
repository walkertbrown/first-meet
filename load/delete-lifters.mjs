#!/usr/bin/env node
// After the window (ruled Dec 3, gap 16): delete the run's load lifters from staging, so they leave the demo host
// desk and the database. Every row of hers goes with her (the schema's cascades); a referee mark that names one
// of them is cleared first. Staging's schema only: it refuses any other.
//
//   DATABASE_URL=<staging> node load/delete-lifters.mjs --run <RUN_ID> [--dry-run]
//
// Her clips stay in staging's R2 folder (a few hundred MB at most, inside the free 10 GB); nothing reads them once
// her rows are gone.
// It prints counts only: no names, no ids, no values from the environment.
import postgres from 'postgres';
import { args, runPattern } from './helpers.mjs';

export const STAGING_SCHEMA = 'staging';

/** The schema this script may delete in, or an error: staging's, and nothing else. */
export function deleteSchema(env = process.env) {
  const schema = env.DB_SCHEMA || STAGING_SCHEMA;
  if (schema !== STAGING_SCHEMA) throw new Error(`refusing: DB_SCHEMA must be "${STAGING_SCHEMA}"`);
  return schema;
}

async function main() {
  const a = args(process.argv.slice(2));
  const run = a.run ?? process.env.RUN_ID;
  let pattern, schema;
  try { pattern = runPattern(run); schema = deleteSchema(); } catch (e) { console.error(e.message); process.exit(2); }
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL (staging) is needed'); process.exit(2); }
  const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { search_path: schema, application_name: 'first-meet-load-delete' } });
  try {
    console.log(JSON.stringify(await deleteLoadLifters(sql, pattern, !!a['dry-run'])));
  } finally { await sql.end(); }
}

/** Deletes the lifters `pattern` names (demo lifters only), in one transaction; counts what it found and deleted. */
export async function deleteLoadLifters(sql, pattern, dry = false) {
  return sql.begin(async tx => {
    const ids = (await tx`select id from lifters where card_name like ${pattern} and is_demo`).map(r => r.id);
    if (!ids.length) return { load_lifters: 0 };
    const [att] = await tx`select count(*)::int as n from attempts where lifter_id = any(${ids}::uuid[])`;
    const counts = { load_lifters: ids.length, their_attempts: att.n };
    if (dry) return { ...counts, deleted: 0 };
    for (const t of ['attempts', 'reviews', 'spot_checks']) await tx`update ${tx(t)} set referee_id = null where referee_id = any(${ids}::uuid[])`;
    const gone = await tx`delete from lifters where id = any(${ids}::uuid[])`;
    return { ...counts, deleted: gone.count };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
