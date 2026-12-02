import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_TEXTS, menuTextByte } from '../src/content/frontend.mjs';
import { MENU_TEXT_RUNS } from '../src/data/menu-texts.mjs';

test('menu text bytes wrap their offset within the text bank', () => {
  const reads = [],
    mem = { read8: (at) => (reads.push(at), 0) };
  menuTextByte(mem, MENU_TEXTS.copyright, 3);
  menuTextByte(mem, 0x81ffff, 2);
  assert.deepEqual(reads, [0x81d585, 0x810001]);
});

test('every named menu text lies in bank 81 with the menu text data', () => {
  const values = Object.values(MENU_TEXTS);
  assert.equal(values.length, 15);
  for (const at of values) assert.equal(at >>> 16, 0x81);
  assert.ok(MENU_TEXT_RUNS.length > 0);
});
