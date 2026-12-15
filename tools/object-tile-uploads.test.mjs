import test from 'node:test';
import assert from 'node:assert/strict';
import {
  characterSource,
  queueTileUploads,
  slotAddress,
} from '../src/platform/object-tile-uploads.mjs';
import { uploadRecordWord } from '../src/platform/transfer-buffers.mjs';
import { cartridgeMemory } from './cartridge-harness.mjs';

const record = (wram, job) => ({
  character: uploadRecordWord(wram, 'sources', job),
  slot: uploadRecordWord(wram, 'addresses', job),
});

test('tile uploads publish both halves in order and advance the slot after the second', () => {
  const log = [],
    { wram } = cartridgeMemory(),
    state = {
      readNext(slot) {
        // Both halves are published before the slot list advances.
        log.push(['next', slot, record(wram, 0), record(wram, 2)]);
        return slot + 0x100;
      },
    },
    cursor = {
      offset: 0xfffe,
      get address() {
        return 0x9b0000 + this.offset;
      },
    },
    mem = {
      wram,
      read8(at) {
        // The second half's cursor read follows the first half's publication.
        log.push(['read', at, record(wram, 0)]);
        return at === 0x9b0000 + 0xfffe ? 0x45 : at === 0x9b0000 + 0xffff ? 0x23 : 0;
      },
    };
  const result = queueTileUploads(mem, state, cursor, 0xfffe, 4);
  assert.equal(result, 0x104);
  assert.equal(cursor.offset, 0x10002);
  // Tile word 2345: offset 2340 in bank 8E + 5, character 5 * 400 + 8D.
  const first = { character: 0x148d, slot: 4 },
    second = { character: 0, slot: 0x14 },
    empty = { character: 0, slot: 0 };
  assert.deepEqual(log, [
    ['read', 0x9bfffe, empty],
    ['read', 0x9bffff, empty],
    ['read', 0x9c0000, first],
    ['read', 0x9c0001, first],
    ['next', 4, first, second],
  ]);
  assert.equal(characterSource(0x148d), 0x932340);
});

test('a supplied pair becomes characters that resolve to its sources and slot words', () => {
  const cursor = { offset: 100, address: 0 },
    state = { readNext: () => 6 },
    pair = [
      { source: 64, bank: 142 },
      { source: 128, bank: 143 },
    ],
    mem = { wram: cartridgeMemory().wram, read8: (at) => at & 255 };
  assert.equal(queueTileUploads(mem, state, cursor, 0xfffe, 2, pair), 6);
  assert.deepEqual(
    [record(mem.wram, 0), record(mem.wram, 2)],
    [
      { character: 1, slot: 2 },
      { character: 0x402, slot: 0x12 },
    ],
  );
  assert.equal(cursor.offset, 104);
  assert.deepEqual([characterSource(1), characterSource(0x402)], [0x8e0040, 0x8f0080]);
  // The slot position's word in motion_offsets (80:AEB4).
  assert.equal(slotAddress(mem, 0x12), 0xc7c6);
});

test('an odd upload record stops the task before the slot is published', () => {
  const { wram } = cartridgeMemory(),
    mem = { wram, read8: () => 0 },
    state = { readNext: () => assert.fail('no slot advance') };
  assert.throws(() => queueTileUploads(mem, state, { offset: 0, address: 0 }, 1, 0), {
    reason: 'state_index_open',
  });
});
