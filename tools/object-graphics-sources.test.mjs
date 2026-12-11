import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { tableByteWord } from '../src/data/named-tables.mjs';
import { highXBits, smallSpriteBits } from '../src/platform/sprite-high-bits.mjs';
import { reversedBits } from '../src/platform/bit-reverse.mjs';
import { queueTileUploads, slotAddress } from '../src/platform/object-tile-uploads.mjs';

test('all sprite patterns, mirrored bytes and tile slot targets use loaded values', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  mem.read8 = () => {
    throw Error('graphics source image read');
  };
  for (const [query, address, count] of [
    [highXBits, 0x80b85e, 128],
    [smallSpriteBits, 0x80b18a, 128],
    [reversedBits, 0x81a017, 256],
  ])
    for (let n = 0; n < count; n++) assert.equal(query(mem, n), raw.read8(address + n));
  for (let offset = 0; offset < 272; offset += 2)
    assert.equal(tableByteWord(mem, 'motion_offsets', offset), raw.read16(0x80aeb4 + offset));
  const jobs = new Map(),
    state = {
      job: (id) => {
        const row = {};
        jobs.set(id, row);
        return row;
      },
      readNext: (slot) => slot + 2,
    },
    cursor = { offset: 0, address: 0 },
    pair = [
      { source: 64, bank: 142 },
      { source: 128, bank: 143 },
    ];
  const table = mem.gameContent.tables.find((t) => t.name === 'motion_offsets');
  // Use a fresh content identity so this edit precedes the source's decode cache.
  mem.gameContent = structuredClone(mem.gameContent);
  mem.gameContent.tables.find((t) => t.name === table.name).values[0] = 1234;
  assert.equal(queueTileUploads(mem, state, cursor, 0, 0, pair), 2);
  assert.equal(slotAddress(mem, jobs.get(2).slot), 1234);
  assert.equal(slotAddress(mem, jobs.get(4).slot), raw.read16(0x80aec4));
  assert.equal(cursor.offset, 4);
});

test('exceptional slot targets retain two ordered byte reads and failures', () => {
  const reads = [],
    mem = { read8: (at) => (reads.push(at), at & 255) };
  assert.equal(tableByteWord(mem, 'motion_offsets', 0x151), 0x0605);
  assert.deepEqual(reads, [0x80b005, 0x80b006]);
  mem.read8 = (at) => {
    reads.push(at);
    if (reads.length === 4) throw Error('high byte');
    return 0;
  };
  assert.throws(() => tableByteWord(mem, 'motion_offsets', 0x151), /high byte/);
});
