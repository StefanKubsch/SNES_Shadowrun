import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomActorList,
  roomActorCount,
  roomActorAt,
  roomActorsEnd,
  placementRunnerIndex,
} from '../src/content/room-actors.mjs';
import { actorPlacementContent } from '../src/content/actors.mjs';
import { ACTOR_TABLE, ACTOR_SCRIPT } from '../src/data/actors.mjs';
import { RUNNER_LAST_INDEX, RUNNER_OBJECT_NUMBERS } from '../src/data/runners.mjs';

test('room actor rows retain captured locations, live bytes and coordinate/height packing', () => {
  const reads = [],
    bytes = [2, 0x23, 0xe1, 0x56, 0xa4, 0x34, 0x12],
    mem = {
      read8(at) {
        reads.push(at);
        return bytes[at] ?? 0;
      },
    },
    list = roomActorList(mem, 0xfffffc);
  assert.deepEqual(reads, []);
  assert.equal(roomActorCount(mem, list), 2);
  assert.deepEqual(roomActorAt(mem, list, 0), {
    x: 0x123,
    y: 0x456,
    height: 0x29c,
    number: 0x1234,
  });
  assert.deepEqual(reads, [0, 1, 2, 3, 4, 5, 6]);
  // The cursor past the rows wraps inside the header's bank.
  assert.equal(roomActorsEnd(mem, list, 0), 1);
  assert.equal(roomActorsEnd(mem, list, 2), 13);
  bytes[1] = 0x99;
  assert.equal(roomActorAt(mem, list, 0).x, 0x199);
  mem.read8 = (at) => {
    if (at === 4) throw new Error('row failed');
    reads.push(at);
    return 0;
  };
  reads.length = 0;
  assert.throws(() => roomActorAt(mem, list, 0), /row failed/);
  assert.deepEqual(reads, [1, 2, 3]);
});

test('placement metadata stays lazy and retains two-byte script reads across the address end', () => {
  const reads = [],
    mem = {
      read8(at) {
        reads.push(at);
        return at === 0xffffff ? 0x34 : 0x12;
      },
    },
    actor = actorPlacementContent(mem, 0xffffff - ACTOR_TABLE - ACTOR_SCRIPT);
  assert.deepEqual(reads, []);
  assert.equal(actor.script, 0x1234);
  assert.deepEqual(reads, [0xffffff, 0]);
  mem.read8 = (at) => {
    if (at === 0) throw new Error('script high byte failed');
    return 0x56;
  };
  assert.throws(() => actor.script, /script high byte failed/);
  mem.read8 = () => 0xab;
  assert.equal(actor.script, 0xabab);
});

test('placement runner search returns ordinary indices and preserves the full wrapped search', () => {
  const reads = [],
    base = 0x800000 + RUNNER_OBJECT_NUMBERS,
    mem = {
      read8(at) {
        reads.push(at);
        return 0;
      },
    };
  assert.equal(placementRunnerIndex(mem, 0), RUNNER_LAST_INDEX / 2);
  assert.deepEqual(reads, [base + RUNNER_LAST_INDEX, base + RUNNER_LAST_INDEX + 1]);
  reads.length = 0;
  assert.throws(() => placementRunnerIndex(mem, 1), { reason: 'group_runner_required' });
  assert.equal(reads.length, 0x10000);
  assert.ok(reads.includes(base + 0xfffe));
  assert.deepEqual(reads.slice(-2), [base + RUNNER_LAST_INDEX + 2, base + RUNNER_LAST_INDEX + 3]);
});
