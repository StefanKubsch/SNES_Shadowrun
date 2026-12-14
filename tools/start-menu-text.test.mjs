import test from 'node:test';
import assert from 'node:assert/strict';
import { menuBuffer, START_MENU_RESOURCES as R } from '../src/platform/start-menu-buffers.mjs';
import {
  writeMenuCharacter,
  clearMenuMap,
  menuArrowOffset,
  menuRow,
  toggleMenuRowHighlight,
} from '../src/platform/start-menu-text.mjs';
const fixture = () => {
  const bytes = new Map(),
    writes = [];
  return {
    bytes,
    writes,
    read8: (at) => bytes.get(at) ?? 0,
    write8(at, value) {
      bytes.set(at, value);
      writes.push(at);
    },
  };
};
test('menu characters retain flips, disabled palette and odd map storage', () => {
  const mem = fixture(),
    font = menuBuffer(mem, 'font'),
    map = menuBuffer(mem, 'map');
  font.setWord(66, 0xc123);
  writeMenuCharacter(mem, 1, 65, 0x400);
  assert.equal(map.word(1), 0xe123);
  assert.equal(mem.bytes.get(R.map + 1), 0x23);
});
test('menu clearing writes exactly the map in descending word order', () => {
  const mem = fixture();
  mem.bytes.set(R.map - 1, 0x55);
  mem.bytes.set(R.map + R.mapBytes, 0xaa);
  clearMenuMap(mem);
  assert.equal(mem.writes.length, 0x800);
  assert.deepEqual(mem.writes.slice(0, 4), [
    R.map + 0x7fe,
    R.map + 0x7ff,
    R.map + 0x7fc,
    R.map + 0x7fd,
  ]);
  assert.equal(menuBuffer(mem, 'map').word(0), 0x2400);
  assert.equal(menuBuffer(mem, 'map').word(0x7fe), 0x2400);
  assert.equal(mem.bytes.get(R.map - 1), 0x55);
  assert.equal(mem.bytes.get(R.map + R.mapBytes), 0xaa);
});
test('menu glyph lookup wraps its index and completes before either destination byte', () => {
  const mem = fixture();
  menuBuffer(mem, 'font').setWord(0xffc0, 0x1234);
  writeMenuCharacter(mem, 0, 0, 0);
  assert.equal(menuBuffer(mem, 'map').word(0), 0x3634);
  const read = mem.read8;
  mem.writes.length = 0;
  mem.read8 = (at) => {
    if (at === R.font + 0xffc1) throw Error('glyph');
    return read(at);
  };
  assert.throws(() => writeMenuCharacter(mem, 0, 0, 0), /glyph/);
  assert.deepEqual(mem.writes, []);
});

test('menu highlight applies the cursor carry and toggles exactly one odd-aligned row', () => {
  const mem = fixture(),
    map = menuBuffer(mem, 'map'),
    cursor = 0x0102,
    row = 0x501;
  map.setByte(row - 1, 0x55);
  map.setWord(row, 0xe123);
  map.setByte(row + 64, 0xaa);
  mem.writes.length = 0;
  assert.equal(menuArrowOffset(cursor), 0x511);
  assert.equal(menuRow(2), 0x514);
  toggleMenuRowHighlight(mem, cursor);
  assert.equal(map.word(row), 0xed23);
  assert.equal(map.word(row + 62), 0x0c00);
  assert.deepEqual(
    mem.writes,
    Array.from({ length: 64 }, (_, offset) => R.map + row + offset),
  );
  toggleMenuRowHighlight(mem, cursor);
  assert.equal(map.word(row), 0xe123);
  assert.equal(map.byte(row - 1), 0x55);
  assert.equal(map.byte(row + 64), 0xaa);
});
