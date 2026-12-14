import test from 'node:test';
import assert from 'node:assert/strict';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { roomPlacementState } from '../src/state/room-placement.mjs';
import { sceneAdditionState } from '../src/state/scene-addition.mjs';
import { mainLoopState } from '../src/state/main-loop.mjs';
import { sceneTileCacheState } from '../src/platform/scene-tile-cache-state.mjs';
import { tileStacksState } from '../src/platform/tile-stack-state.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { blankMemory } from './state-storage-contract.mjs';

test(`room, zone and tile work keeps split fields and partial triple writes`, () => {
  const mem = blankMemory(),
    placement = roomPlacementState(mem.wram),
    addition = sceneAdditionState(mem.wram),
    loop = mainLoopState(mem),
    cache = sceneTileCacheState(mem.wram),
    tiles = tileStacksState(mem.wram),
    palette = paletteState(mem.wram);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  addition.position = 0x1357;
  assert.equal(mem.read16Bank0(0x0c), 0x1357);
  placement.actorFlags = 0x2468;
  assert.equal(tiles.freeOffset, 0x2468);
  placement.memberIndex = 7;
  assert.equal(cache.stackOffset, 14);
  cache.stackOffset = 0xffff;
  assert.equal(placement.memberIndex, 0xffff / 2);
  loop.zone.count = 0x1234;
  assert.equal(tiles.first, 0x1234);
  tiles.second = 0x5678;
  tiles.third = 0x9abc;
  // Pending writes address the triple by its word offsets (the stack steps by words).
  tiles.writePending(2, 0xfedc);
  assert.equal(tiles.first, 0x1234);
  assert.equal(tiles.second, 0xfedc);
  assert.equal(tiles.third, 0x9abc);
  assert.throws(() => tiles.writePending(1, 0), { reason: 'state_index_open' });
  // The room start words share the zone words, as in the original.
  loop.zone.y = 0x4321;
  assert.equal(loop.room.startDirection, 0x4321);
  assert.equal(loop.room.startHeight, 0x1234);
  // The local at 6B is each service's own word (step 260).
  addition.scratch = 0xabcd;
  assert.equal(palette.paletteOffset, 0);
  assert.equal(addition.scratch, 0xabcd);
  cache.key = 0x1122;
  cache.head = 0x3344;
  cache.previous = 0x5566;
  // The cache lookup words are the cache's own (step 261), not direct page bytes.
  assert.deepEqual([cache.key, cache.head, cache.previous], [0x1122, 0x3344, 0x5566]);
  assert.equal(mem.read16Bank0(0x7a), 0);
  assert.equal(mem.read16Bank0(0x7c), 0);
  assert.equal(mem.read16Bank0(0x7e), 0);
  assert.equal(objectWork(mem.wram).clockSum[0], 0x2468);
  for (const at of [0x0c, 0x1a, 0x1c, 0x20, 0x26, 0x6b, 0x7a, 0x7c, 0x7e])
    assert.equal(mem.wram[at], 0);
});
