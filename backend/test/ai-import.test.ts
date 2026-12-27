// Syllabus import tests. The model is a local HTTP server that answers like the gateway, so nothing is billed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { strToU8, zipSync } from 'fflate';
import { Hono } from 'hono';
import { PDFDocument } from 'pdf-lib';
import { createImportRoutes, createReadSyllabus, importLimitsFrom, readItems, wordText } from '../src/ai-import.ts';
import { createTake } from '../src/ai-plan.ts';

const item = { title: 'תרגיל 4', course: 'סטטיסטיקה', due: '2027-01-05', date_guessed: false, estimated_hours: null, source: 'תרגיל 4 5.1.27' };
const today = '2026-12-27';
const pdf = async (pages: number) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return Buffer.from(await doc.save()).toString('base64');
};

const p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const word = (body: string, name = 'word/document.xml') => zipSync({ [name]: strToU8(`<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`) });
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const jpeg = Buffer.from('ffd8ffe000104a464946', 'hex');

test('items: valid fields are kept and the student sees the source', () => {
  assert.deepEqual(readItems({ items: [{ ...item, estimated_hours: 12.2 }] }).items, [
    { title: 'תרגיל 4', course: 'סטטיסטיקה', due: '2027-01-05', estHours: 12, dateGuessed: false, source: 'תרגיל 4 5.1.27' },
  ]);
});

test('items: an impossible date or duration becomes missing, never a made-up value', () => {
  for (const due of ['2027-02-30', '5.1.27', '', null, 7]) {
    const [r] = readItems({ items: [{ ...item, due, date_guessed: true }] }).items;
    assert.equal(r!.due, null);
    assert.equal(r!.dateGuessed, false);
  }
  for (const h of [0, -1, 500, '3', NaN]) assert.equal(readItems({ items: [{ ...item, estimated_hours: h }] }).items[0]!.estHours, null);
});

test('items: a date without a written year is marked even when the model does not say so', () => {
  const guessed = (due: string, source: string) => readItems({ items: [{ ...item, due, source }] }).items[0]!.dateGuessed;
  for (const s of ['תרגיל 5 19/1', 'תרגיל 5 | 19.1', 'תרגיל 27, יום חמישי']) assert.equal(guessed('2027-01-19', s), true, s);
  for (const s of ['19.1.27', '19/1/2027', '19-1-27', '19 בינואר 2027']) assert.equal(guessed('2027-01-19', s), false, s);
});

test('items: repeats and items without a title are dropped, and the list is bounded', () => {
  assert.equal(readItems({ items: [item, item, { ...item, title: ' ' }, null] }).items.length, 1);
  assert.equal(readItems({ items: Array.from({ length: 99 }, (_, i) => ({ ...item, title: `תרגיל ${i}` })) }).items.length, 60);
  assert.equal(readItems({ items: [{ ...item, title: 'א'.repeat(500) }] }).items[0]!.title.length, 120);
});

test('items: a wrong shape is an error', () => {
  for (const bad of [null, {}, { items: 'x' }]) assert.throws(() => readItems(bad));
});

test('limits: imports have their own daily count', async () => {
  assert.deepEqual(importLimitsFrom({}), { perUser: 5, total: 50 });
  const seen: unknown[] = [];
  await createTake(async (_s, p) => (seen.push(p[0]), { rows: [{}] }), { perUser: 1, total: 1 }, 'import:')('u1');
  assert.deepEqual(seen, ['import:u1', 'import:*']);
});

function app(deps: any) {
  const a = new Hono<{ Variables: { userId: string } }>();
  a.use('*', async (c, next) => { c.set('userId', 'u1'); await next(); });
  a.route('/import', createImportRoutes({ take: async () => true, read: null, ...deps }));
  return (body: unknown) => a.request('/import/syllabus', { method: 'POST', body: JSON.stringify(body) });
}

test('route: bad input and unusable files are refused before anything is counted or sent', async () => {
  let taken = 0, asked = 0;
  const post = app({ take: async () => (taken++, true), read: async () => (asked++, { items: [] }) });
  const status = async (body: unknown) => (await post(body)).status;
  assert.equal((await app({})({ today, text: 'x' })).status, 503);
  assert.equal(await status({ today }), 400);
  assert.equal(await status({ today, text: 'x', file: 'x' }), 400);
  assert.equal(await status({ today: '2027-02-30', text: 'x' }), 400);
  assert.equal(await status({ today, text: 'א'.repeat(30_001) }), 413);
  for (const bad of [Buffer.from('not a file we know'), Buffer.from('%PDF-1.7 broken'), Buffer.from('d0cf11e0a1b11ae1', 'hex'), word(p('x'), 'xl/workbook.xml'), word(''), word(p('x')).subarray(0, 40)])
    assert.equal(await status({ today, file: b64(bad) }), 415);
  assert.equal(await status({ today, file: 'A'.repeat(5_000_000) }), 413);
  assert.equal(await status({ today, file: b64(word(p('א'.repeat(9_000_000)))) }), 415, 'unpacks to too much');
  assert.equal(await status({ today, file: b64(word(p('א'.repeat(60_001)))) }), 422);
  assert.equal(await status({ today, file: await pdf(21) }), 422);
  assert.deepEqual([taken, asked], [0, 0]);
  assert.equal(await status({ today, file: await pdf(20) }), 200);
  assert.equal(await status({ today, text: 'תרגיל 4' }), 200);
  assert.deepEqual([taken, asked], [2, 2]);
});

test('word: paragraphs, table rows and special characters are read; deleted text is not', () => {
  const row = `<w:tr><w:tc>${p('תרגיל 1')}</w:tc><w:tc>${p('5.1.27')}</w:tc></w:tr>`;
  const del = '<w:p><w:del><w:r><w:delText>נמחק</w:delText></w:r></w:del></w:p>';
  assert.equal(wordText(word(`${p('ד&quot;ר כהן &amp; &#1488;')}<w:tbl>${row}</w:tbl>${del}${p('סוף')}`)), 'ד"ר כהן & א\nתרגיל 1 | 5.1.27 |\nסוף');
});

test('route: 429 at the daily limit, without calling the model', async () => {
  let asked = 0;
  const post = app({ take: async () => false, read: async () => (asked++, { items: [] }) });
  assert.equal((await post({ today, text: 'x' })).status, 429);
  assert.equal(asked, 0);
});

async function withGateway(reply: { status?: number; body: object }, run: (read: any, seen: any[]) => Promise<void>) {
  const seen: any[] = [];
  const server = createServer((q, s) => {
    let raw = '';
    q.on('data', (d) => (raw += d)).on('end', () => {
      seen.push(JSON.parse(raw));
      s.writeHead(reply.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as any;
  try {
    await run(createReadSyllabus({ NEON_AI_GATEWAY_TOKEN: 't', NEON_AI_GATEWAY_BASE_URL: `http://127.0.0.1:${port}` }), seen);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
const message = (extra: object) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'm', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
  stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_1', name: 'list_assignments', input: { items: [item] } }], ...extra,
});

test('model call: each kind of file is sent the right way, and the user id is not', () =>
  withGateway({ body: message({}) }, async (read, seen) => {
    const data = await pdf(1);
    const r = await app({ read })({ today, file: data });
    assert.equal(((await r.json()) as any).items[0].due, '2027-01-05');
    assert.deepEqual(seen[0].messages[0].content[0], { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } });
    await app({ read })({ today, file: b64(jpeg) });
    assert.deepEqual(seen[1].messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64(jpeg) } });
    await app({ read })({ today, file: b64(word(p('תרגיל 4'))) });
    assert.equal(seen[2].messages[0].content[0].text, '<document>\nתרגיל 4\n</document>');
    assert.doesNotMatch(JSON.stringify(seen), /"u1"/);
  }));

test('model call: a cut-off answer or a gateway error becomes 502, with no details', async () => {
  for (const reply of [{ body: message({ stop_reason: 'max_tokens' }) }, { status: 403, body: { error: { message: 'secret detail' } } }])
    await withGateway(reply, async (read, seen) => {
      const r = await app({ read })({ today, text: 'x' });
      assert.equal(r.status, 502);
      assert.doesNotMatch(await r.text(), /secret/);
      assert.equal(seen.length, 1, 'no retry');
    });
});
