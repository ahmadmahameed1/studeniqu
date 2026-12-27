// Task suggestion tests. The model is a local HTTP server that answers like the gateway, so nothing is billed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Hono } from 'hono';
import { createSuggestTask, createTaskRoutes, readSuggestion, taskLimitsFrom } from '../src/ai-task.ts';

const today = '2026-12-27';
const good = { estimated_hours: 4, steps: ['קריאת החומר', 'פתרון שאלות', 'בדיקה'], reason: 'לפי תרגיל שבועי רגיל.' };
const app = (deps: any) => {
  const a = new Hono<{ Variables: { userId: string } }>();
  a.use('*', async (c, n) => (c.set('userId', 'u1'), n()));
  a.route('/task', createTaskRoutes({ suggest: async () => good as any, take: async () => true, ...deps }));
  return (body: unknown) => a.request('/task/suggest', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
};

test('suggestion: hours are rounded to half an hour, and impossible ones are dropped', () => {
  assert.equal(readSuggestion({ ...good, estimated_hours: 3.7 }, []).estHours, 3.5);
  assert.equal(readSuggestion({ ...good, estimated_hours: 0.1 }, []).estHours, 0.5);
  for (const h of [0, -2, 900, '4', null, NaN]) assert.equal(readSuggestion({ ...good, estimated_hours: h }, []).estHours, null);
});

test('suggestion: steps the task has, repeats and empty ones are dropped, and the list is bounded', () => {
  assert.deepEqual(readSuggestion({ ...good, steps: ['בדיקה', ' ', 'סיכום', 'סיכום', 5] }, [' בדיקה ']).subtasks, ['סיכום']);
  assert.equal(readSuggestion({ ...good, steps: Array.from({ length: 30 }, (_, i) => `שלב ${i}`) }, []).subtasks.length, 8);
  for (const bad of [null, {}, { steps: 'x' }]) assert.throws(() => readSuggestion(bad, []));
});

test('route: bad input is 400, no model is 503, over the limit is 429, a failure is 502', async () => {
  const body = { today, title: 'תרגיל 3' };
  for (const bad of ['{', {}, { today }, { title: 'x', today: 'soon' }, { title: '  ', today }]) assert.equal((await app({})(bad)).status, 400);
  assert.equal((await app({ suggest: null })(body)).status, 503);
  assert.equal((await app({ take: async () => false })(body)).status, 429);
  assert.equal((await app({ suggest: async () => { throw new Error('x'); } })(body)).status, 502);
  assert.equal((await app({})(body)).status, 200);
  assert.deepEqual(taskLimitsFrom({ AI_TASK_LIMIT: '3' }), { perUser: 3, total: 200 });
});

test('model call: only the task is sent, without the user id or unknown fields', async () => {
  let seen: any;
  const server = createServer((q, s) => {
    let raw = '';
    q.on('data', (d) => (raw += d)).on('end', () => {
      seen = JSON.parse(raw);
      s.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'tool_use', id: 't', name: 'suggest_task', input: good }],
      }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    const suggest = createSuggestTask({ NEON_AI_GATEWAY_TOKEN: 't', NEON_AI_GATEWAY_BASE_URL: `http://127.0.0.1:${(server.address() as any).port}` });
    const r = await app({ suggest })({ today, title: 'תרגיל 3', course: 'סטטיסטיקה', due: 'x', email: 'secret@example.com', subtasks: ['בדיקה'] });
    assert.deepEqual(await r.json(), { estHours: 4, subtasks: ['קריאת החומר', 'פתרון שאלות'], reason: good.reason });
    assert.match(JSON.stringify(seen.messages), /תרגיל 3/);
    assert.doesNotMatch(JSON.stringify(seen), /"u1"|secret@/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
