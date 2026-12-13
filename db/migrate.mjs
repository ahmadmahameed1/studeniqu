// Applies db/schema.sql to the linked Neon branch over HTTPS (works where port 5432 is blocked).
// Run: npm run db:migrate   (reads DATABASE_URL from .env.local, which `neon link` writes; never commit it)
import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Run `neon link` (or `neon env pull`) first.');
  process.exit(1);
}

const sql = neon(url);
const text = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
const statements = text
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(/;\s*$/m)
  .map((s) => s.trim())
  .filter(Boolean);

const before = await sql.query(
  "select table_name from information_schema.tables where table_schema = 'public' order by 1"
);
console.log('Tables before:', before.map((r) => r.table_name).join(', ') || '(none)');

await sql.transaction(statements.map((s) => sql.query(s)));

const after = await sql.query(
  "select table_name from information_schema.tables where table_schema = 'public' order by 1"
);
console.log('Applied', statements.length, 'statements. Tables now:', after.map((r) => r.table_name).join(', '));
