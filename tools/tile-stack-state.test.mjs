import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tileStacksState } from '../src/state/tile-stacks.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { internTileStack } from '../src/game/scene-load.mjs';
import * as W from '../src/data/wram.mjs';

const stopReason = (run) => {
  try {
    run();
  } catch (error) {
    return error.taskBoundary ? error.reason : error;
  }
  return null;
};

test(`tile interning keeps flip reuse and the empty chain back link`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  detachCameraMaps(mem.wram);
  const tiles = tileStacksState(mem.wram);
  tiles.writeHead(0, 0xffff);
  tiles.writeFree(0, 2);
  tiles.freeOffset = 0;
  tiles.first = tiles.second = tiles.third = 0;
  assert.equal(internTileStack(mem.wram), 1);
  assert.equal(tiles.freeOffset, 0xfffe);
  assert.equal(tiles.entry(2).next, 0xffff);
  // The back link of the empty chain end lands in the wall tiles at 7F:C6A7.
  assert.equal(mem.read16(W.WRAM + W.TILE_STACK_PREVIOUS + 0xffff), 2);
  tiles.first = 0x4000;
  assert.equal(internTileStack(mem.wram), 0x4001);
  assert.equal(tiles.entry(2).uses, 1);
  assert.equal(tiles.freeOffset, 0xfffe);
});

test(`tile stack offsets outside their tables stop the task`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  const tiles = tileStacksState(mem.wram);
  assert.equal(
    stopReason(() => tiles.entry(1)),
    'tile_stack_offset_open',
  );
  assert.equal(
    stopReason(() => tiles.writeFree(-2, 0x5678)),
    'tile_stack_offset_open',
  );
  assert.equal(
    stopReason(() => tiles.readHead(0x200)),
    'tile_stack_offset_open',
  );
  tiles.entry(0x7fe).first = 0x1234;
  assert.equal(mem.read16(W.WRAM + W.TILE_STACK_FIRST + 0x7fe), 0x1234);
});
