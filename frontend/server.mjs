// Serves the static web app. No dependencies. Railway sets PORT.
// AUTH_URL, API_URL and REALTIME_URL point each environment at its own backend and Neon branch.
// They are public URLs, not secrets. When they are not set, js/config.js is served as it is.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT ?? 8765);
const { AUTH_URL, API_URL, REALTIME_URL } = process.env;

const given = [AUTH_URL, API_URL, REALTIME_URL].filter(Boolean).length;
if (given !== 0 && given !== 3) {
  console.error('Set all of AUTH_URL, API_URL and REALTIME_URL, or none of them.');
  process.exit(1);
}
const envConfig = given === 3
  ? `window.Studeniqu = window.Studeniqu || {};\nwindow.Studeniqu.config = ${JSON.stringify({
      authUrl: AUTH_URL, apiUrl: API_URL.replace(/\/$/, ''), realtimeUrl: REALTIME_URL
    })};\n`
  : null;

// Only the app's own folders are public, not this file or package.json.
const PUBLIC = /^(index\.html|(css|js|data|tests)\/.+)$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

function send(req, res, status, type, body) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = createServer(async (req, res) => {
  const text = TYPES['.md'];
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, text, 'Method not allowed');
  let path;
  try {
    path = normalize(decodeURIComponent(req.url.split('?')[0])).split(sep).join('/').replace(/^\/+/, '');
  } catch {
    return send(req, res, 400, text, 'Bad request');
  }
  if (path === '' || path === '.') path = 'index.html';
  if (path === 'js/config.js' && envConfig) return send(req, res, 200, TYPES['.js'], envConfig);
  if (!PUBLIC.test(path)) return send(req, res, 404, text, 'Not found');
  try {
    send(req, res, 200, TYPES[extname(path)] ?? 'application/octet-stream', await readFile(join(root, path)));
  } catch {
    send(req, res, 404, text, 'Not found');
  }
});

server.listen(port, '0.0.0.0', () => console.log(`studeniqu frontend listening on port ${port}`));
process.once('SIGTERM', () => server.close(() => process.exit(0)));
