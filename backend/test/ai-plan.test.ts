// AI planning tests. The model is a local HTTP server that answers like the gateway, so nothing is billed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Hono } from 'hono';
import { buildPrompt, cleanOptions, createAskModel, createPlanRoutes, createTake, limitsFrom, readAnswer, readLang } from '../src/ai-plan.ts';
import type { PlanRequest } from '../src/ai-plan.ts';

const task = (id: string, due: string, status = 'todo') => ({ id, title: 'עבודה', course: '', due, estHours: 4, status, subtasks: [] });
const none = cleanOptions({}, new Set());
const req: PlanRequest = {
  text: 'להוריד עומס ביום שלישי',
  today: '2026-12-27',
  tasks: [task('uuid-late', '2026-12-31'), task('uuid-soon', '2026-12-29'), task('uuid-done', '2026-12-28', 'done')],
  availability: { 0: 2, 1: 2, 2: 4, 3: 2, 4: 2, 5: 0, 6: 3 },
  options: none,
};
const answer = {
  understood: true, reply: 'הורדתי את העומס ביום שלישי.', mode: 'week', excluded_days: [], max_hours_per_day: null,
  extra_hours: [], day_limits: [{ day: 2, hours: 2 }], priority_tasks: ['T1'], skipped_tasks: [],
};

test('prompt: weekdays match dates, tasks are sorted, done tasks are left out', () => {
  const data = JSON.parse(buildPrompt(req).split('\n')[1]!);
  assert.deepEqual(data.days[0], { date: '2026-12-27', day: 0, name: 'ראשון', free_hours: 2 });
  assert.equal(data.days[2].name, 'שלישי');
  assert.deepEqual(data.tasks.map((t: any) => [t.id, t.due]), [['T1', '2026-12-29'], ['T2', '2026-12-31']]);
  assert.doesNotMatch(buildPrompt(req), /uuid/);
});

test('answer: short ids become the real ids', () => {
  const r = readAnswer(answer, req);
  assert.equal(r.ok, true);
  assert.deepEqual(r.options.dayLimits, { 2: 2 });
  assert.deepEqual(r.options.priorityTasks, ['uuid-soon']);
});

test('answer: unknown tasks, days and hours are dropped', () => {
  const r = readAnswer({ ...answer, priority_tasks: ['T9'], excluded_days: [9, 5], day_limits: [{ day: 1, hours: 99 }], max_hours_per_day: -1 }, req);
  assert.deepEqual(r.options, { ...none, excludedDays: [5] });
});

test('answer: a request that was not understood changes nothing', () => {
  const r = readAnswer({ ...answer, understood: false, reply: 'לאיזה יום?' }, req);
  assert.deepEqual(r, { ok: false, reply: 'לאיזה יום?', options: none });
});

test('answer: an explanation without a change is not reported as a change', () => {
  const r = readAnswer({ ...answer, day_limits: [], priority_tasks: [], reply: 'כדאי להוסיף את העבודה לרשימה.' }, req);
  assert.deepEqual(r, { ok: false, reply: 'כדאי להוסיף את העבודה לרשימה.', options: none });
});

test('answer: a wrong shape is an error, not a change', () => {
  for (const bad of [null, {}, { ...answer, reply: '' }, { ...answer, mode: 'month' }, { ...answer, day_limits: 'x' }])
    assert.throws(() => readAnswer(bad, req));
});

test('AI is off without the gateway variables, and limits have safe defaults', () => {
  assert.equal(createAskModel({}), null);
  assert.deepEqual(limitsFrom({}), { perUser: 20, total: 300 });
  assert.deepEqual(limitsFrom({ AI_DAILY_LIMIT: '5', AI_DAILY_LIMIT_TOTAL: 'x' }), { perUser: 5, total: 300 });
});

test('limits: over the personal limit the shared count is not touched', async () => {
  const seen: unknown[] = [];
  const take = createTake(async (_sql, p) => (seen.push(p[0]), { rows: p[0] === 'full' ? [] : [{}] }), { perUser: 1, total: 1 });
  assert.equal(await take('full'), false);
  assert.equal(await take('u1'), true);
  assert.deepEqual(seen, ['full', 'u1', '*']);
});

const message = (extra: object) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 },
  stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 'toolu_1', name: 'update_plan', input: answer }], ...extra,
});

async function withGateway(reply: { status?: number; body: object }, run: (ask: any, seen: any[]) => Promise<void>) {
  const seen: any[] = [];
  const server = createServer((q, s) => {
    let raw = '';
    q.on('data', (d) => (raw += d)).on('end', () => {
      seen.push({ url: q.url, headers: q.headers, body: JSON.parse(raw) });
      s.writeHead(reply.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as any;
  try {
    await run(createAskModel({ NEON_AI_GATEWAY_TOKEN: 'test-token', NEON_AI_GATEWAY_BASE_URL: `http://127.0.0.1:${port}` }), seen);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('model call: goes to the gateway with the token and reads the tool call', () =>
  withGateway({ body: message({}) }, async (ask, seen) => {
    const r = await ask(req);
    assert.deepEqual(r.options.dayLimits, { 2: 2 });
    assert.equal(seen[0].url, '/anthropic/v1/messages');
    assert.equal(seen[0].headers.authorization, 'Bearer test-token');
    assert.equal(seen[0].headers['x-api-key'], undefined);
    assert.equal(seen[0].body.model, 'claude-haiku-5-5');
  }));

test('model call: the reply language follows the app, and Hebrew is the default', () =>
  withGateway({ body: message({}) }, async (ask, seen) => {
    await ask(req);
    await ask({ ...req, lang: 'en' });
    await ask({ ...req, lang: 'ar' });
    assert.deepEqual(seen.map((s) => /write the reply in (\w+)/.exec(s.body.system)?.[1]), ['Hebrew', 'English', 'Arabic']);
    assert.match(JSON.stringify(seen[2].body.messages), /الأحد/);
    assert.deepEqual(['en', 'ar', 'he', 'xx', null, {}].map(readLang), ['en', 'ar', 'he', 'he', 'he', 'he']);
  }));

test('model call: a cut-off, refused or text-only answer is an error', async () => {
  for (const extra of [{ stop_reason: 'max_tokens' }, { stop_reason: 'refusal', content: [] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'שלום' }] }])
    await withGateway({ body: message(extra) }, async (ask) => { await assert.rejects(ask(req)); });
});

function app(deps: any) {
  const a = new Hono<{ Variables: { userId: string } }>();
  a.use('*', async (c, next) => { c.set('userId', 'u1'); await next(); });
  a.route('/plan', createPlanRoutes({ take: async () => true, validate: (b: any) => ({ tasks: b.tasks, availability: b.availability }), ask: null, ...deps }));
  return (body: unknown) => a.request('/plan/chat', { method: 'POST', body: JSON.stringify(body) });
}

test('route: 503 when AI is off, 400 for bad input, 429 at the limit without calling the model', async () => {
  let asked = 0;
  const ask = async () => (asked++, { ok: true, reply: 'x', options: none });
  assert.equal((await app({})(req)).status, 503);
  assert.equal((await app({ ask })({ ...req, text: ' ' })).status, 400);
  assert.equal((await app({ ask })({ ...req, text: 'א'.repeat(501) })).status, 400);
  assert.equal((await app({ ask })({ ...req, today: 'today' })).status, 400);
  assert.equal((await app({ ask, take: async () => false })(req)).status, 429);
  assert.equal(asked, 0);
  assert.equal((await app({ ask })(req)).status, 200);
});

test('route: a gateway error (no credits) becomes 502, with no details for the browser', () =>
  withGateway({ status: 403, body: { error: { message: 'secret detail' } } }, async (ask, seen) => {
    const r = await app({ ask })(req);
    assert.equal(r.status, 502);
    assert.doesNotMatch(await r.text(), /secret/);
    assert.equal(seen.length, 1, 'no retry');
  }));
