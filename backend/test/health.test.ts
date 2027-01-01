import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.NEON_AUTH_BASE_URL ??= 'https://auth.example.test/neondb/auth';
process.env.NEON_AUTH_JWKS_URL ??= 'https://auth.example.test/neondb/auth/.well-known/jwks.json';
process.env.DATABASE_URL ??= 'postgres://user:pass@localhost:1/none';

const { default: app, pool } = await import('../src/app.ts');

test('/health answers without touching the database, so Neon can sleep', async () => {
  let queries = 0;
  const original = pool.query;
  pool.query = (async () => { queries++; return { rows: [] }; }) as any;
  try {
    const res = await app.request('/health');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(queries, 0);
    const db = await app.request('/health/db');
    assert.deepEqual(await db.json(), { ok: true, database: true });
    assert.equal(queries, 1);
  } finally { pool.query = original; }
});

test('/health/db reports a database that does not answer', async () => {
  const original = pool.query;
  pool.query = (async () => { throw new Error('down'); }) as any;
  try { assert.equal((await app.request('/health/db')).status, 503); } finally { pool.query = original; }
});
