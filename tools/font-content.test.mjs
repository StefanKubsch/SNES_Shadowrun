import test from 'node:test';
import assert from 'node:assert/strict';
import { glyphRow, glyphWidth, glyphWidthWord } from '../src/content/font.mjs';
import { offsetMask, widthMask } from '../src/platform/text-masks.mjs';
import { partialTile } from '../src/platform/state-bar-tiles.mjs';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';

test('all raster masks and partial status tiles use loaded records without image reads', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const masks = mem.gameContent.tables.find((t) => t.name === 'text_masks'),
    tiles = mem.gameContent.tables.find((t) => t.name === 'bar_remainder_tiles');
  mem.read8 = () => {
    throw Error('raster image read');
  };
  for (let n = 0; n < masks.values.length / 2; n++)
    assert.equal(offsetMask(mem, n), raw.read16(0x81ac8d + n * 2));
  for (let n = 0; n <= 8; n++) assert.equal(widthMask(mem, n), raw.read16(0x81ac9d + n * 2));
  for (let n = 0; n < tiles.values.length; n++)
    assert.equal(partialTile(mem, n), raw.read16(0x81b026 + n * 2));
  mem.gameContent = structuredClone(cartridge.gameContent);
  const edited = mem.gameContent.tables.find((t) => t.name === 'text_masks');
  edited.values[16] = 0;
  edited.values[17] = 128;
  mem.gameContent.tables.find((t) => t.name === 'bar_remainder_tiles').values[0] = 0;
  assert.equal(widthMask(mem, 0), 0x8000);
  assert.equal(partialTile(mem, 0), 0);
});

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

test('text masks index words and wrap the doubled index to a word', () => {
  const { reads, mem } = recorder();
  offsetMask(mem, 3);
  widthMask(mem, 8);
  widthMask(mem, 0x8000);
  assert.deepEqual(reads, [0x81ac93, 0x81ac94, 0x81acad, 0x81acae, 0x81ac9d, 0x81ac9e]);
});
