import test from 'node:test';
import assert from 'node:assert/strict';
import { menuBuffer, START_MENU_RESOURCES as R } from '../src/platform/start-menu-buffers.mjs';
import {
  writeMenuCharacter,
  clearMenuMap,
  drawMenuText,
  drawSaveSlotLabel,
  menuArrowOffset,
  menuRow,
  toggleMenuRowHighlight,
} from '../src/platform/start-menu-text.mjs';
import { startMenuState } from '../src/state/start-menu.mjs';
const fixture = () => {
  const bytes = new Map(),
    writes = [];
  return {
    wram: new Uint8Array(0x20000),
    bytes,
    writes,
    read8: (at) => bytes.get(at) ?? 0,
    write8(at, value) {
      bytes.set(at, value);
      writes.push(at);
    },
  };
};

test('menu text reads live through a bank wrap and samples attributes once', () => {
  const mem = fixture(),
    state = startMenuState(mem),
    source = 0x81ffff,
    font = menuBuffer(mem, 'font'),
    map = menuBuffer(mem, 'map'),
    write = mem.write8;
  font.setWord(66, 0x0045);
  font.setWord(74, 0x0242);
  mem.bytes.set(source, 65);
  mem.bytes.set(0x810000, 66);
  state.textXor = 0x0400;
  mem.write8 = (at, value) => {
    write(at, value);
    if (at === R.map + 2) {
      mem.bytes.set(0x810000, value);
      state.textXor = 0;
    }
  };
  drawMenuText(mem, 2, source);
  assert.equal(map.word(2), 0x2045);
  assert.equal(map.word(4), 0x2242);
  assert.deepEqual(mem.writes.slice(-4), [R.map + 2, R.map + 3, R.map + 4, R.map + 5]);
});

test('translated menu offsets wrap before writing and stop at a zero byte', () => {
  const mem = fixture(),
    text = 0x81d531,
    font = menuBuffer(mem, 'font'),
    map = menuBuffer(mem, 'map');
  mem.frontendTextEdits = { texts: new Map([[text, { shift: 2, codes: [65, 256, 66] }]]) };
  font.setWord(66, 0x0001);
  drawMenuText(mem, 0xfffe, text);
  assert.equal(map.word(0), 0x2401);
  assert.equal(map.word(2), 0);
});

test('extra slot digit uses the translation position observed after the glyph read', () => {
  const mem = fixture(),
    text = 0x81e425,
    font = menuBuffer(mem, 'font'),
    map = menuBuffer(mem, 'map'),
    read = mem.read8;
  mem.frontendTextEdits = { texts: new Map([[text, { shift: -1, codes: [65, 49] }]]) };
  font.setWord(66, 0x0001);
  font.setWord(34, 0x0002);
  font.setWord(38, 0x0007);
  mem.read8 = (at) => {
    if (at === R.font + 38)
      mem.frontendTextEdits.texts.set(text, { shift: 1, codes: [65, 49], slotIndex: 1 });
    return read(at);
  };
  drawSaveSlotLabel(mem, 2);
  assert.equal(map.word(0x513), 0x2401);
  assert.equal(map.word(0x515), 0x2402);
  assert.equal(map.word(0x517), 0x2407);
});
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
