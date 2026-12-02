import test from 'node:test';
import assert from 'node:assert/strict';
import { glyphRow, glyphWidth, glyphWidthWord, textTreeWord } from '../src/content/font.mjs';
import { offsetMask, widthMask } from '../src/platform/text-masks.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('glyph widths and rows read the original tables, past their ends as well', () => {
  const { reads, mem } = recorder();
  assert.equal(glyphWidth(mem, 0x41), 0x4d);
  assert.equal(glyphWidthWord(mem, 0x41), 0x4e4d);
  assert.equal(glyphRow(mem, 0xffff), 0xcf);
  assert.deepEqual(reads, [0x81ac4d, 0x81ac4d, 0x81ac4e, 0x96f2cf]);
});

test('text tree words read low then high byte at the byte index', () => {
  const { reads, mem } = recorder();
  assert.equal(textTreeWord(mem, 0xfffe), 0xfffe);
  assert.deepEqual(reads, [0x9e7ffe, 0x9e7fff]);
});

test('text masks index words and wrap the doubled index to a word', () => {
  const { reads, mem } = recorder();
  offsetMask(mem, 3);
  widthMask(mem, 8);
  widthMask(mem, 0x8000);
  assert.deepEqual(reads, [0x81ac93, 0x81ac94, 0x81acad, 0x81acae, 0x81ac9d, 0x81ac9e]);
});
