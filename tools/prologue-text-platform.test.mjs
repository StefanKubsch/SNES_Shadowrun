import test from 'node:test';
import assert from 'node:assert/strict';
import { titleBuffer, TITLE_RESOURCES as R } from '../src/platform/title-buffers.mjs';
import { writePrologueCharacter } from '../src/platform/prologue-text.mjs';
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
