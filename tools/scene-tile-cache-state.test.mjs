import { SCENE_TILE_WORK_LAYOUT, sceneTileWork } from '../src/platform/scene-tile-work.mjs';
import { toWram, restoreWram } from './to-wram.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { sceneTileCacheState, TILE_CACHE_LAYOUT } from '../src/platform/scene-tile-cache-state.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { uploadSceneTilesSequence } from '../src/platform/scene-tiles.mjs';
import * as W from '../src/data/wram.mjs';
import { clearSceneTileCache, findSceneTile } from '../src/platform/scene-tile-cache.mjs';
import { tileStacksState, TILE_STACK_LAYOUT } from '../src/platform/tile-stack-state.mjs';

test('composition and quarter storage stay live through the platform and snapshot restoration', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    base = W.WRAM + SCENE_TILE_WORK_LAYOUT.tileCompose;
  mem.write16(base, 0xabcd);
  const cache = sceneTileCacheState(mem.wram),
    work = sceneTileWork(mem.wram);
  assert.notEqual(work.tileCompose.buffer, mem.wram.buffer);
  assert.equal(cache.readComposed(0, 2), 0xabcd);
  work.tileCompose[1] = 0x12;
  assert.equal(mem.read16(base), 0x12cd);
  cache.writeComposed(31, 0x56, 1);
  assert.throws(() => cache.writeComposed(31, 0x9876, 2), { reason: 'state_index_open' });
  assert.equal(work.tileCompose[31], 0x56, 'invalid word writes leave the final byte intact');
  work.tileQuarter[0] = 96;
  assert.equal(cache.quarter, 96);
  const snapshot = toWram(mem);
  cache.quarter = 0;
  cache.writeComposed(0, 0, 2);
  restoreWram(mem, snapshot);
  assert.equal(cache.quarter, 96);
  assert.equal(cache.readComposed(0, 2), 0x12cd);
  assert.equal(sceneTileWork(mem.wram), work);
});

test('scene uploads read later stack members and their shared cursor after composition', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    cache = sceneTileCacheState(mem.wram),
    stacks = tileStacksState(mem.wram),
    reads = [],
    writes = [],
    video = {
      setVramIncrement() {},
      setVramAddress() {},
      writeVramWords() {
        throw Error('occupied stack must be composed');
      },
      writeVramBytes(...bytes) {
        writes.push(bytes);
        cache.stackOffset = TILE_STACK_LAYOUT.lastOffset;
      },
    },
    sequence = uploadSceneTilesSequence(mem, video);
  sequence.next().value();
  stacks.entry(0).uses = 0;
  stacks.entry(0).first = 0;
  stacks.entry(0).second = 0;
  stacks.entry(2).second = 1;
  stacks.entry(2).third = 0;
  stacks.entry(4).third = 2;
  cache.entry(0).key = 0;
  cache.readData = (at, size) => {
    reads.push([at, size]);
    if (at === 0) cache.stackOffset = 2;
    if (at === 32) cache.stackOffset = 4;
    return 0;
  };
  const upload = sequence.next().value;
  assert.equal(writes.length, 0, 'preparing a step never writes video');
  upload();
  assert.deepEqual(
    reads,
    Array.from({ length: 48 }, (_, index) => [index * 2, 2]),
  );
  assert.equal(writes.length, 16);
  assert.ok(writes.every(([low, high]) => low === 0 && high === 0));
  assert.equal(sequence.next().done, true, 'the next step uses the live cursor after upload');
});

test('tile cache hits keep flip quarters and failed loads retain the published eviction', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    cache = sceneTileCacheState(mem.wram),
    unavailable = {
      read8() {
        throw new Error('source unavailable');
      },
    };
  clearSceneTileCache(mem.wram);
  cache.entry(2).key = 4;
  for (const flip of [0, 0x4000, 0x8000, 0xc000])
    for (let quarter = 0; quarter < 4; quarter++) {
      assert.equal(findSceneTile(mem.wram, unavailable, flip | 4 | quarter), 128 + quarter * 32);
      assert.equal(cache.head, 2);
      assert.equal(cache.entry(2).next, 0);
      assert.equal(cache.entry(0).next, 4);
    }
  clearSceneTileCache(mem.wram);
  assert.throws(() => findSceneTile(mem.wram, unavailable, 11), /source unavailable/);
  assert.equal(cache.head, 126);
  assert.equal(cache.entry(124).next, 0xffff);
  assert.equal(cache.entry(126).next, 0);
  assert.equal(cache.entry(126).key, 8);
  assert.equal(cache.dataOffset, 8064);
  assert.equal(cache.quarter, 96);
});

test(`scene tile cache keeps the adjacent terminator over the collision owner and stops outside it`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  detachSceneRoom(mem.wram);
  detachCameraMaps(mem.wram);
  detachCollisionStorage(mem.wram);
  const cache = sceneTileCacheState(mem.wram),
    writes = [],
    video = {
      setVramIncrement() {},
      setVramAddress() {},
      writeVramWords: (value) => writes.push(value),
      writeVramBytes: (...value) => writes.push(value),
    },
    sequence = uploadSceneTilesSequence(mem, video);
  sequence.next().value();
  assert.equal(cache.entry(TILE_CACHE_LAYOUT.lastOffset).next, 0xffff);
  cache.entry(-2).key = 0x1234;
  assert.equal(cache.entry(TILE_CACHE_LAYOUT.lastOffset).next, 0x1234);
  cache.dataOffset = 0xffff;
  assert.equal(cache.output, (TILE_CACHE_LAYOUT.data - 1) & 0xffff);
  cache.quarter = 32;
  assert.equal(mem.read16(W.WRAM + SCENE_TILE_WORK_LAYOUT.tileQuarter), 32);
  cache.writeComposed(0, 0xabcd, 2);
  cache.writeComposed(1, 0x12, 1);
  assert.equal(cache.readComposed(0, 2), 0x12cd);
  // The cache data lies in the collision owner: 64 entries of 128 bytes. A read past
  // the owner's fields (only a damaged data offset) stops the task.
  mem.write16(W.WRAM + TILE_CACHE_LAYOUT.data + 0x1ffe, 0x5678);
  assert.equal(cache.readData(0x1ffe, 2), 0x5678);
  assert.equal(cache.readData(0x1fff, 1), 0x56);
  assert.throws(() => cache.readData(0xffff, 2), { reason: 'state_index_open' });
  assert.throws(() => cache.readComposed(32, 1), { reason: 'state_index_open' });
  cache.entry(0).next = 0;
  assert.throws(() => sequence.next().value(), {
    taskBoundary: true,
    reason: 'tile_cache_end_required',
  });
  assert.equal(writes.length, 0);
});
