import test from 'node:test';
import assert from 'node:assert/strict';
import { PICTURE_BANK, pictureBankOf, pictureLayout } from '../src/content/pictures.mjs';
import { highXBits, smallSpriteBits } from '../src/platform/sprite-high-bits.mjs';
import { actorRecordReference } from '../src/content/actors.mjs';
import { partialTile } from '../src/platform/state-bar-tiles.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('picture records select bank 9C with bit 15 and carry each byte into the next bank', () => {
  assert.equal(pictureBankOf(0x7fff), PICTURE_BANK);
  assert.equal(pictureBankOf(0x8000), PICTURE_BANK + 1);
  const { reads, mem } = recorder();
  const layout = pictureLayout(mem, 0x9c, 0xffff);
  assert.equal(layout.cells[0], 2);
  assert.deepEqual(reads, [0x9d0001, 0x9cffff, 0x9d0000, 0x9d0002]);
});

test('sprite high table patterns and state bar sources read their original places', () => {
  const { reads, mem } = recorder();
  highXBits(mem, 0x12);
  smallSpriteBits(mem, 0x34);
  actorRecordReference(mem, 318 * 7);
  partialTile(mem, 0x8001);
  assert.deepEqual(reads, [0x80b870, 0x80b1be, 0x8db8d2, 0x8db8d3, 0x81b028, 0x81b029]);
});
