// STUDENIQU API (Hono). Started by server.ts; runs as the backend service on Railway.
// Every data route requires a Neon Auth sign-in token (JWT) and only touches the signed-in user's rows.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Pool } from 'pg';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createReadSyllabus, createImportRoutes, importLimitsFrom } from './ai-import.ts';
import { createAskModel, createPlanRoutes, createTake, limitsFrom } from './ai-plan.ts';
import { createSuggestTask, createTaskRoutes, taskLimitsFrom } from './ai-task.ts';
import { createNotesRealtime, notesQuery } from './notes-live.ts';

// Set per environment on Railway, and in .env.local for local work. Fail at start, not on the first request.
for (const name of ['DATABASE_URL', 'NEON_AUTH_BASE_URL', 'NEON_AUTH_JWKS_URL']) {
  if (!process.env[name]) throw new Error(`${name} is not set`);
}
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10_000 });
// Neon closes idle connections when it scales to zero; without a listener that would crash the process.
pool.on('error', (e) => console.error('idle database connection closed:', e.message));
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL!));
const issuer = new URL(process.env.NEON_AUTH_BASE_URL!).origin;
// The Realtime secret seals live queries; never sent to the browser.
const realtimeSecret = process.env.NEON_REALTIME_SECRET;
const realtime = realtimeSecret ? createNotesRealtime(realtimeSecret) : null;
// AI planning is on only when the Neon AI Gateway variables are set.
const askModel = createAskModel(process.env);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sites allowed to call the API from a browser: comma-separated ALLOWED_ORIGINS, or the local frontend.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:8765,http://127.0.0.1:8765')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const STATUSES = ['todo', 'doing', 'done'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TASKS = 500;
const MAX_SUBTASKS = 50;
const MAX_PLAN_BYTES = 200_000;
const MAX_SESSIONS = 200;

type Task = {
  id: string;
  title: string;
  course: string;
  due: string;
  estHours: number | null;
  status: string;
  subtasks: { title: string; done: boolean }[];
};
type PlanningSession = { approvedAt: string; mode: 'day' | 'week'; seconds: number; changes: number };
type State = {
  tasks: Task[];
  availability: Record<string, number>;
  approvedPlan: object | null;
  planningSessions: PlanningSession[];
};

class BadRequest extends Error {}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// Same rules as frontend/js/data.js parseImport, so the database only holds valid data.
function validateState(body: any): State {
  if (!body || typeof body !== 'object') throw new BadRequest('Body must be a JSON object.');
  if (!Array.isArray(body.tasks)) throw new BadRequest('tasks must be an array.');
  if (body.tasks.length > MAX_TASKS) throw new BadRequest(`At most ${MAX_TASKS} tasks.`);

  const seen = new Set<string>();
  const tasks: Task[] = body.tasks.map((t: any, i: number) => {
    const n = i + 1;
    if (!t || typeof t !== 'object') throw new BadRequest(`Task ${n} is not an object.`);
    const title = str(t.title, 120);
    if (!title) throw new BadRequest(`Task ${n} has no title.`);
    if (typeof t.due !== 'string' || !DATE_RE.test(t.due) || Number.isNaN(Date.parse(t.due)))
      throw new BadRequest(`Task ${n} has no valid due date.`);
    const id = str(t.id, 64);
    if (!id || seen.has(id)) throw new BadRequest(`Task ${n} has a missing or duplicate id.`);
    seen.add(id);
    const est = t.estHours == null || t.estHours === '' ? null : Number(t.estHours);
    if (est !== null && !(est >= 0 && est <= 200)) throw new BadRequest(`Task ${n} has an invalid duration.`);
    const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
    if (subs.length > MAX_SUBTASKS) throw new BadRequest(`Task ${n} has too many subtasks.`);
    return {
      id,
      title,
      course: str(t.course, 80),
      due: t.due,
      estHours: est,
      status: STATUSES.includes(t.status) ? t.status : 'todo',
      subtasks: subs
        .filter((s: any) => s && str(s.title, 120))
        .map((s: any) => ({ title: str(s.title, 120), done: s.done === true })),
    };
  });

  const availability: Record<string, number> = {};
  for (let d = 0; d < 7; d++) {
    const v = body.availability ? Number(body.availability[d]) : 0;
    availability[d] = v >= 0 && v <= 24 ? v : 0;
  }

  const plan = body.approvedPlan;
  let approvedPlan: object | null = null;
  if (plan && typeof plan === 'object' && Array.isArray(plan.days)) {
    if (JSON.stringify(plan).length > MAX_PLAN_BYTES) throw new BadRequest('approvedPlan is too large.');
    approvedPlan = plan;
  }
  // Same rules as cleanSessions in frontend/js/data.js; only the latest measurements are kept.
  const sessions: any[] = Array.isArray(body.planningSessions) ? body.planningSessions : [];
  const planningSessions: PlanningSession[] = sessions
    .filter((s) => s && typeof s === 'object' && typeof s.seconds === 'number' && s.seconds >= 0 && s.seconds <= 86400)
    .slice(-MAX_SESSIONS)
    .map((s) => ({
      approvedAt: str(s.approvedAt, 40),
      mode: s.mode === 'day' ? 'day' : 'week',
      seconds: Math.round(s.seconds),
      changes: s.changes >= 0 ? Math.floor(s.changes) : 0,
    }));
  return { tasks, availability, approvedPlan, planningSessions };
}

const app = new Hono<{ Variables: { userId: string } }>();

app.use(
  '*',
  cors({
    origin: (origin) => (ALLOWED_ORIGINS.includes(origin) ? origin : null),
    allowMethods: ['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  })
);

app.get('/', (c) => c.json({ ok: true, service: 'studeniqu-backend', realtime: Boolean(realtime), ai: Boolean(askModel) }));

// Called around the clock (about every 30 s), so it must not touch the database: a query here keeps
// the Neon compute awake day and night and uses up the free monthly quota.
app.get('/health', (c) => c.json({ ok: true }));

// Does the database answer? For checks by hand only. Never point a monitor at this.
app.get('/health/db', async (c) => {
  try {
    await pool.query('select 1 from tasks limit 1');
    return c.json({ ok: true, database: true });
  } catch (e) {
    console.error('health check failed:', (e as Error).message);
    return c.json({ ok: false, database: false }, 503);
  }
});

// Verify the Neon Auth token before any data route.
const requireUser = async (c: any, next: () => Promise<void>) => {
  const header = c.req.header('authorization') ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return c.json({ error: 'unauthorized' }, 401);
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, { issuer });
    if (!payload.sub) return c.json({ error: 'unauthorized' }, 401);
    c.set('userId', payload.sub);
  } catch {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
};
app.use('/state', requireUser);
app.use('/plan/*', requireUser);
app.use('/import/*', requireUser);
app.use('/task/*', requireUser);
app.use('/notes', requireUser);
app.use('/notes/*', requireUser);

// Free-text plan changes: POST /plan/chat. It returns a proposal and saves nothing but the usage count.
app.route(
  '/plan',
  createPlanRoutes({ ask: askModel, take: createTake((sql, params) => pool.query(sql, params), limitsFrom(process.env)), validate: validateState })
);

// Hours and steps suggested for one task: POST /task/suggest. The student approves them in the app.
app.route(
  '/task',
  createTaskRoutes({
    suggest: createSuggestTask(process.env),
    take: createTake((sql, params) => pool.query(sql, params), taskLimitsFrom(process.env), 'task:'),
  })
);

// Assignments found in a syllabus: POST /import/syllabus. The document is not stored, and the tasks are saved only
// after the student approves them in the app.
app.route(
  '/import',
  createImportRoutes({
    read: createReadSyllabus(process.env),
    take: createTake((sql, params) => pool.query(sql, params), importLimitsFrom(process.env), 'import:'),
  })
);

// Seal the signed-in user's notes query. The client subscribes with it and renews it before it expires (60 s).
app.post('/notes/live', async (c) => {
  if (!realtime) return c.json({ error: 'realtime is not configured' }, 503);
  return c.json(await realtime.seal({ query: notesQuery(c.get('userId')) }));
});

// Add a note. One statement, and it returns its transaction id so the client can wait for it to arrive live.
app.post('/notes', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Body must be valid JSON.' }, 400);
  }
  const text = str(body?.body, 280);
  const id = typeof body?.id === 'string' && UUID_RE.test(body.id) ? body.id : crypto.randomUUID();
  if (!text) return c.json({ error: 'body is required.' }, 400);
  const { rows } = await pool.query(
    `insert into notes (id, user_id, body) values ($1, $2, $3)
     on conflict (id) do nothing
     returning id, pg_current_xact_id()::text as txid`,
    [id, c.get('userId'), text]
  );
  if (!rows[0]) return c.json({ error: 'A note with this id already exists.' }, 409);
  return c.json({ kind: 'committed', id: rows[0].id, txid: rows[0].txid }, 201);
});

// Delete one of the user's own notes.
app.delete('/notes/:id', async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) return c.json({ error: 'not found' }, 404);
  const { rows } = await pool.query(
    'delete from notes where id = $1 and user_id = $2 returning pg_current_xact_id()::text as txid',
    [id, c.get('userId')]
  );
  if (!rows[0]) return c.json({ error: 'not found' }, 404);
  return c.json({ kind: 'committed', txid: rows[0].txid });
});

app.get('/state', async (c) => {
  const userId = c.get('userId');
  const [tasks, settings] = await Promise.all([
    pool.query(
      `select id, title, course, to_char(due, 'YYYY-MM-DD') as due, est_hours, status, subtasks
         from tasks where user_id = $1 order by position, due`,
      [userId]
    ),
    pool.query('select availability, approved_plan, planning_sessions from student_settings where user_id = $1', [userId]),
  ]);
  const s = settings.rows[0];
  return c.json({
    saved: Boolean(s) || tasks.rowCount! > 0,
    tasks: tasks.rows.map((r) => ({
      id: r.id,
      title: r.title,
      course: r.course,
      due: r.due,
      estHours: r.est_hours == null ? null : Number(r.est_hours),
      status: r.status,
      subtasks: r.subtasks,
    })),
    availability: s ? s.availability : null,
    approvedPlan: s ? s.approved_plan : null,
    planningSessions: s ? s.planning_sessions : [],
    aiPlanning: Boolean(askModel),
  });
});

// Replace the user's whole state in one transaction (the app saves after every change).
app.put('/state', async (c) => {
  const userId = c.get('userId');
  let state: State;
  try {
    state = validateState(await c.req.json());
  } catch (e) {
    return c.json({ error: e instanceof BadRequest ? e.message : 'Body must be valid JSON.' }, 400);
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('delete from tasks where user_id = $1', [userId]);
    for (const [i, t] of state.tasks.entries()) {
      await client.query(
        `insert into tasks (user_id, id, title, course, due, est_hours, status, subtasks, position)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [userId, t.id, t.title, t.course, t.due, t.estHours, t.status, JSON.stringify(t.subtasks), i]
      );
    }
    await client.query(
      `insert into student_settings (user_id, availability, approved_plan, planning_sessions, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (user_id) do update
         set availability = excluded.availability, approved_plan = excluded.approved_plan,
             planning_sessions = excluded.planning_sessions, updated_at = now()`,
      [userId, JSON.stringify(state.availability), state.approvedPlan ? JSON.stringify(state.approvedPlan) : null, JSON.stringify(state.planningSessions)]
    );
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    console.error('save failed', e);
    return c.json({ error: 'save failed' }, 500);
  } finally {
    client.release();
  }
  return c.json({ ok: true, tasks: state.tasks.length });
});

export default app;
