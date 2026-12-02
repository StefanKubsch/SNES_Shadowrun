import test from 'node:test';
import assert from 'node:assert/strict';
import { queueTileUploads } from '../src/platform/object-tile-uploads.mjs';

test('tile uploads publish both halves in order and advance the slot after the second', () => {
  const log = [],
    jobs = new Map(),
    state = {
      job(index) {
        if (!jobs.has(index)) {
          const job = {};
          for (const name of ['source', 'bank', 'address'])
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
  assert.deepEqual(result, { job: 2, tileSlot: 0x104 });
  assert.equal(cursor.offset, 0x10002);
  assert.deepEqual(log, [
    ['read', 0x9bfffe],
    ['read', 0x9bffff],
    ['job', 0, 'source', 0x2340],
    ['job', 0, 'bank', 0x8e + 5],
    ['read', 0x80aeb8],
    ['read', 0x80aeb9],
    ['job', 0, 'address', 0],
    ['read', 0x9c0000],
    ['read', 0x9c0001],
    ['job', 2, 'source', 0],
    ['job', 2, 'bank', 0x8e],
    ['read', 0x80aec8],
    ['read', 0x80aec9],
    ['job', 2, 'address', 0],
    ['next', 4],
  ]);
});
