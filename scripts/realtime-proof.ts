// Proves the live query end to end: seal it (server SDK), subscribe (client SDK), write a real row, see it arrive.
// Run: node --env-file=.env.local scripts/realtime-proof.ts
// Uses a throwaway user id and deletes its rows at the end. Prints no secrets.
import { createRealtimeClient, type LiveQueryState } from '@neon/realtime/client';
import { neon } from '@neondatabase/serverless';
import { createNotesRealtime, notesQuery, type Note } from '../api/notes-live.ts';

const { DATABASE_URL, NEON_REALTIME_URL, NEON_REALTIME_SECRET } = process.env;
if (!DATABASE_URL || !NEON_REALTIME_URL || !NEON_REALTIME_SECRET) {
  console.error('Missing env. Run: neon env pull --service postgres --service realtime');
  process.exit(1);
}

const sql = neon(DATABASE_URL);
const userId = `realtime-proof-${crypto.randomUUID().slice(0, 8)}`;
const t0 = Date.now();
const log = (msg: string) => console.log(`[+${String(Date.now() - t0).padStart(5)} ms] ${msg}`);

// 1. Seal the query on the "server" (here: this trusted script) for one user.
const sealed = await createNotesRealtime(NEON_REALTIME_SECRET).seal({ query: notesQuery(userId) });
log(`sealed query for ${userId}, expires in ${Math.round((sealed.expiresAt - Date.now()) / 1000)} s`);

// 2. Subscribe with the client SDK, the same one the browser uses.
const client = createRealtimeClient({ url: NEON_REALTIME_URL });
const sub = client.subscribe(sealed); // materialized: the client keeps the current rows

// Wait until the subscriber's current rows satisfy a condition. A change can arrive as a 'changes' batch
// or as a full 'rows' result, so check the rows rather than the update type.
const rowsNow = () => (sub.getSnapshot().data ?? []) as Note[];
const waiters: Array<() => boolean> = [];
const until = (match: (rows: Note[]) => boolean, ms = 15000) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for a live update')), ms);
    const check = () => (match(rowsNow()) ? (clearTimeout(timer), resolve(), true) : false);
    if (!check()) waiters.push(check);
  });

const recheck = () => {
  for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i]()) waiters.splice(i, 1);
};
sub.onStateChange((s: LiveQueryState) => {
  log(`state: ${s.status}${s.error ? ` (${s.error.code}: ${s.error.message})` : ''}`);
  recheck();
});
sub.onUpdate((u: any) => {
  if (u.type === 'rows') log(`full result: ${u.rows.length} rows`);
  else
    for (const ch of u.changes)
      log(`change in tx ${u.batch.txids.join(',')}: ${ch.type}${'row' in ch && ch.row ? ` -> ${JSON.stringify({ id: ch.row.id, body: ch.row.body })}` : ''}`);
  recheck();
});

let exitCode = 0;
try {
  await until(() => sub.getState().status === 'live');

  // 3. A real write, in its own transaction, from a different connection (HTTPS driver).
  const id = crypto.randomUUID();
  const gotInsert = until((rows) => rows.some((r) => r.id === id));
  const [ins] = await sql.query(
    `insert into notes (id, user_id, body) values ($1, $2, $3) returning pg_current_xact_id()::text as txid`,
    [id, userId, 'Hello from a real INSERT']
  );
  log(`inserted note ${id.slice(0, 8)}… in tx ${ins.txid}`);
  await gotInsert;
  log(`subscriber now has: ${JSON.stringify(rowsNow().map((r) => ({ id: r.id.slice(0, 8) + '…', body: r.body, created_at: r.created_at })))}`);

  // 4. And a delete, to show removals stream too.
  const gotRemove = until((rows) => !rows.some((r) => r.id === id));
  const [del] = await sql.query(`delete from notes where id = $1 returning pg_current_xact_id()::text as txid`, [id]);
  log(`deleted it in tx ${del.txid}`);
  await gotRemove;
  log(`subscriber now has ${rowsNow().length} rows`);
  log('PASS');
} catch (e) {
  exitCode = 1;
  log(`FAIL: ${(e as Error).message}`);
} finally {
  sub.unsubscribe();
  client.close();
  await sql.query('delete from notes where user_id = $1', [userId]);
}
process.exit(exitCode);
