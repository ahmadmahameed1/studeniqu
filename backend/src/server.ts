// Starts the API as a normal Node.js server. Railway sets PORT.
import { serve } from '@hono/node-server';
import app, { pool } from './app.ts';

const port = Number(process.env.PORT ?? 8787);
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(`studeniqu backend listening on port ${info.port}`);
});

// Railway sends SIGTERM when a new deployment replaces this one: finish open requests, then exit.
process.once('SIGTERM', () => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
});
