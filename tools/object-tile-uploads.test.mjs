import test from 'node:test';
import assert from 'node:assert/strict';
import {
  characterSource,
  queueTileUploads,
  slotAddress,
} from '../src/platform/object-tile-uploads.mjs';

test('tile uploads publish both halves in order and advance the slot after the second', () => {
  const log = [],
    jobs = new Map(),
    state = {
      job(index) {
        if (!jobs.has(index)) {
          const job = {};
          for (const name of ['character', 'slot'])
            Object.defineProperty(job, name, {
              set(value) {
                log.push(['job', index, name, value]);
              },
            });
          jobs.set(index, job);
        }
        return jobs.get(index);
      },
      readNext(slot) {
        log.push(['next', slot]);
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
      read8(at) {
        log.push(['read', at]);
        return at === 0x9b0000 + 0xfffe ? 0x45 : at === 0x9b0000 + 0xffff ? 0x23 : 0;
      },
    };
  const result = queueTileUploads(mem, state, cursor, 0xfffe, 4);
  assert.equal(result, 0x104);
  assert.equal(cursor.offset, 0x10002);
  // Tile word 2345: offset 2340 in bank 8E + 5, character 5 * 400 + 8D.
  assert.deepEqual(log, [
    ['read', 0x9bfffe],
    ['read', 0x9bffff],
    ['job', 0, 'character', 0x148d],
    ['job', 0, 'slot', 4],
    ['read', 0x9c0000],
    ['read', 0x9c0001],
    ['job', 2, 'character', 0],
    ['job', 2, 'slot', 0x14],
    ['next', 4],
  ]);
  assert.equal(characterSource(0x148d), 0x932340);
});

test('a supplied pair becomes characters that resolve to its sources and slot words', () => {
  const jobs = {},
    cursor = { offset: 100, address: 0 },
    state = { job: (n) => (jobs[n] ??= {}), readNext: () => 6 },
    pair = [
      { source: 64, bank: 142 },
      { source: 128, bank: 143 },
    ],
    mem = { read8: (at) => at & 255 };
  assert.equal(queueTileUploads(mem, state, cursor, 0xfffe, 2, pair), 6);
  assert.deepEqual(jobs, { 0: { character: 1, slot: 2 }, 2: { character: 0x402, slot: 0x12 } });
  assert.equal(cursor.offset, 104);
  assert.deepEqual([characterSource(1), characterSource(0x402)], [0x8e0040, 0x8f0080]);
  // The slot position's word in motion_offsets (80:AEB4).
  assert.equal(slotAddress(mem, 0x12), 0xc7c6);
});
