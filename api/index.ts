// STUDENIQU API on Neon Functions.
// Every data route requires a Neon Auth sign-in token (JWT) and only touches the signed-in user's rows.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Pool } from 'pg';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { attachDatabasePool } from '@neon/functions';

// Neon injects these into the function at runtime.
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL!));
const issuer = new URL(process.env.NEON_AUTH_BASE_URL!).origin;

// Sites allowed to call the API from a browser.
const ALLOWED_ORIGINS = [
  'https://ahmadmahameed1.github.io',
  'http://localhost:8765',
  'http://127.0.0.1:8765',
];

const STATUSES = ['todo', 'doing', 'done'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TASKS = 500;
const MAX_SUBTASKS = 50;
const MAX_PLAN_BYTES = 200_000;

type Task = {
  id: string;
  title: string;
  course: string;
  due: string;
  estHours: number | null;
  status: string;
  subtasks: { title: string; done: boolean }[];
};
type State = { tasks: Task[]; availability: Record<string, number>; approvedPlan: object | null };

class BadRequest extends Error {}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// Same rules as js/data.js parseImport, so the database only holds valid data.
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
  return { tasks, availability, approvedPlan };
}

const app = new Hono<{ Variables: { userId: string } }>();

app.use(
  '*',
  cors({
    origin: (origin) => (ALLOWED_ORIGINS.includes(origin) ? origin : null),
    allowMethods: ['GET', 'PUT', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  })
);

app.get('/', (c) => c.json({ ok: true, service: 'studeniqu-api' }));

// Verify the Neon Auth token before any data route.
app.use('/state', async (c, next) => {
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
});

app.get('/state', async (c) => {
  const userId = c.get('userId');
  const [tasks, settings] = await Promise.all([
    pool.query(
      `select id, title, course, to_char(due, 'YYYY-MM-DD') as due, est_hours, status, subtasks
         from tasks where user_id = $1 order by position, due`,
      [userId]
    ),
    pool.query('select availability, approved_plan from student_settings where user_id = $1', [userId]),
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
      `insert into student_settings (user_id, availability, approved_plan, updated_at)
       values ($1, $2, $3, now())
       on conflict (user_id) do update
         set availability = excluded.availability, approved_plan = excluded.approved_plan, updated_at = now()`,
      [userId, JSON.stringify(state.availability), state.approvedPlan ? JSON.stringify(state.approvedPlan) : null]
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
