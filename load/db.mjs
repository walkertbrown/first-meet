// A read-only connection for the load test's collectors: DATABASE_URL (staging's), in DB_SCHEMA (staging's is
// "staging"). Every transaction is read only, so nothing here can change a row.
import postgres from 'postgres';

export function readOnlySql() {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL (staging) is needed'); process.exit(2); }
  const schema = process.env.DB_SCHEMA || 'staging';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) { console.error('bad DB_SCHEMA'); process.exit(2); }
  return postgres(url, {
    max: 1, onnotice: () => {},
    connection: { search_path: schema, default_transaction_read_only: 'on', application_name: 'first-meet-load-collect' },
  });
}
