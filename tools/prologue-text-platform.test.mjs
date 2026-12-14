import test from 'node:test';
import assert from 'node:assert/strict';
import { titleBuffer, TITLE_RESOURCES as R } from '../src/platform/title-buffers.mjs';
import { writePrologueCharacter, writePrologueLine } from '../src/platform/prologue-text.mjs';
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
test('prologue glyphs keep flips and low character bits, and blanks skip the font', () => {
  const mem = fixture(),
    map = titleBuffer(mem, 'prologueMap');
  titleBuffer(mem, 'prologueFont').setWord(66, 0xfffe);
  writePrologueCharacter(mem, 1, 65);
  assert.equal(map.word(1), 0xc0fe);
  mem.read8 = () => {
    throw Error('unexpected font read');
  };
  writePrologueCharacter(mem, 1);
  assert.deepEqual([mem.bytes.get(R.prologueMap + 1), mem.bytes.get(R.prologueMap + 2)], [0, 0]);
});
test('prologue wrapped glyph lookup retains long destination carry and partial writes', () => {
  const mem = fixture(),
    at = 0x7effff - R.prologueMap;
  titleBuffer(mem, 'prologueFont').setWord(0xffc0, 0xabcd);
  const write = mem.write8;
  mem.write8 = (address, value) => {
    if (address === 0x7f0000) throw Error('destination');
    write(address, value);
  };
  assert.throws(() => writePrologueCharacter(mem, at, 0), /destination/);
  assert.equal(mem.bytes.get(0x7effff), 0xcd);
  assert.equal(mem.bytes.has(0x7f0000), false);
});

test('prologue row wrap preserves cursor and end-delay publication before trailing blanks', () => {
  const mem = fixture(),
    text = titleBuffer(mem, 'prologueText'),
    font = titleBuffer(mem, 'prologueFont'),
    state = { prologueScroll: 16, prologueRead: 0, prologueDelay: 3 },
    write = mem.write8;
  text.setByte(0, 65);
  font.setWord(66, 0xc07e);
  mem.write8 = (address, value) => {
    if (address === R.prologueMap + 32) throw Error('trailing blank');
    write(address, value);
  };
  assert.throws(() => writePrologueLine(mem, state, 4000), /trailing blank/);
  assert.equal(titleBuffer(mem, 'prologueMap').word(30), 0xc07e);
  assert.equal(state.prologueRead, 2);
  assert.equal(state.prologueDelay, 3);

  mem.write8 = (address) => {
    assert.equal(address, R.prologueMap);
    throw Error('end blank');
  };
  assert.throws(() => writePrologueLine(mem, state, 4000), /end blank/);
  assert.equal(state.prologueRead, 2);
  assert.equal(state.prologueDelay, 4000);
});
