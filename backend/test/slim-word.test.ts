// The browser cuts a Word file down to its text part (slimWord in frontend/js/syllabus.js). Checks that the server reads the result.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { strToU8, zipSync } from 'fflate';
import { wordText } from '../src/ai-import.ts';

const window = { Studeniqu: {} as any };
runInNewContext(readFileSync(new URL('../../frontend/js/syllabus.js', import.meta.url), 'utf8'), { window, Uint8Array, DataView });
const slim = window.Studeniqu.syllabus.slimWord as (b: Uint8Array) => Uint8Array | null;

const xml = strToU8('<w:document><w:body><w:p><w:r><w:t>תרגיל 1: 5.1.27</w:t></w:r></w:p></w:body></w:document>');
const picture = new Uint8Array(4_000_000).map((_, i) => (i * 7919) >> 3);
const docx = (name: string, level: 0 | 6) =>
  zipSync({ '[Content_Types].xml': strToU8('<x/>'), 'word/media/image1.png': [picture, { level: 0 }], [name]: [xml, { level }] });

test('slimWord: a big Word file becomes small and reads the same', () => {
  for (const [name, level] of [['word/document.xml', 6], ['word/document.xml', 0], ['word/document2.xml', 6]] as const) {
    const big = docx(name, level);
    const small = slim(big)!;
    assert.ok(big.length > 3 * 1024 * 1024 && small.length < 2000);
    assert.equal(wordText(small), 'תרגיל 1: 5.1.27');
  }
});

test('slimWord: other or damaged files give null', () => {
  assert.equal(slim(zipSync({ 'xl/workbook.xml': xml })), null);
  assert.equal(slim(docx('word/document.xml', 6).subarray(0, 5000)), null);
});
