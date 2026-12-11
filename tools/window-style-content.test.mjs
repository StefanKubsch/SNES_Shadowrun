import { tableSourceByte } from '../src/data/named-tables.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { windowStyleColours, windowStyleSource } from '../src/platform/window-styles.mjs';
import { tableEntries } from '../src/data/named-tables.mjs';

const fields = (mem, index) => {
  const source = windowStyleSource(mem, index);
  return { tiles: source.tiles, bank: source.colourBank, offset: source.colourOffset };
};
test('all window source fields and colours match with image reads disabled', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  raw.gameContent = null;
  mem.gameContent = structuredClone(cartridge.gameContent);
  mem.read8 = () => assert.fail('window image read');
  const source = fields(mem, 0);
  assert.deepEqual(source, fields(raw, 0));
  assert.deepEqual(
    windowStyleColours(mem, source.bank, source.offset),
    windowStyleColours(raw, source.bank, source.offset),
  );
  // Style 1 reuses the second long entry as its tile source, but has no colour entry.
  assert.equal(windowStyleSource(mem, 1).tiles, source.bank * 0x10000 + source.offset);
  assert.throws(() => windowStyleSource(mem, 1).colourBank, /window image read/);
});
test('edited zero-valued source fields and colours are authoritative after cloning', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const table = mem.gameContent.tables.find((t) => t.name === 'aa9c_sources');
  const source = tableEntries(mem, 'aa9c_sources')[1];
  table.values[0] = 0;
  const palette = mem.gameContent.paletteRanges.find((row) => row.token === 0x81ff1a);
  palette.values[16] = 0;
  palette.values[17] = 0xffff;
  mem.read8 = () => assert.fail('window image read');
  assert.equal(windowStyleSource(mem, 0).tiles, 0);
  assert.deepEqual(
    windowStyleColours(mem, source >>> 16, source & 0xffff).colours,
    [0, 0, 255, 255, 0, 0],
  );
});
test('every wrapped style index preserves exceptional byte ordering outside loaded tables', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  raw.gameContent = null;
  for (let index = 0; index <= 0xffff; index++) {
    const reads = [],
      expected = [],
      byte = (at) => tableSourceByte(mem, at) ?? at & 255;
    raw.read8 = (at) => (expected.push(at), byte(at));
    mem.read8 = (at) => (reads.push(at), byte(at));
    // Outside the two loaded entries every field keeps the original read order.
    const offset = (index * 3) & 0xffff;
    if (offset < 6) continue;
    assert.deepEqual(fields(mem, index), fields(raw, index));
    // Bytes inside other loaded tables come from them; the rest keep the read order.
    assert.deepEqual(
      reads,
      expected.filter((at) => tableSourceByte(mem, at) === undefined),
    );
  }
  const reads = [];
  mem.read8 = (at) => {
    reads.push(at);
    throw Error('missing colour');
  };
  assert.throws(() => windowStyleSource(mem, 1).colourOffset, /missing colour/);
  assert.deepEqual(reads, [0x80ffb3]);
});
