import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { sceneBuildingState, SCENE_GEOMETRY } from '../src/state/scene-building.mjs';
import { tileStacksState } from '../src/state/tile-stacks.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';

test(`scene layer state preserves pointer widths and stops at buffer boundaries`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachSceneRoom(mem.wram);
  detachCameraMaps(mem.wram);
  const state = sceneBuildingState(mem.wram),
    tiles = tileStacksState(mem.wram);
  state.blocks.bankWord = 0x1234;
  assert.equal(state.blocks.bank, 0x34);
  assert.equal(state.attributes.offset, 0x12);
  state.attributes.offset = 0x5678;
  state.definition.bank = 0x9a;
  assert.equal(state.attributes.offset, 0x5678);
  state.attributes.bankWord = 0xabcd;
  assert.equal(state.count, 0xab);
  state.graphic.bank = 0x8d;
  assert.equal(state.count, 0xab);
  // Offsets past a buffer stop the task instead of reaching the next table.
  assert.throws(() => state.low.write(SCENE_GEOMETRY.layerBytes, 0x1234), {
    reason: 'scene_buffer_offset_open',
  });
  assert.throws(() => state.walls.map.write(SCENE_GEOMETRY.wallMapBytes, 0xabcd), {
    reason: 'scene_buffer_offset_open',
  });
  tiles.entry(0).first = 0x1234;
  state.walls.heights.write(0, 0xabcd);
  state.selectLayer('low');
  const savedLayer = state.layer(state.draw.layerBase);
  state.selectLayer('high');
  savedLayer.write(0, 0x4321);
  assert.equal(state.low.read(0), 0x4321);
  assert.equal(state.high.read(0), 0);
  state.clearLayers();
  assert.equal(state.low.read(0), 0);
  assert.equal(tiles.entry(0).first, 0x1234);
  state.clearWallMap();
  assert.equal(state.walls.map.read(0), 0xffff);
  assert.equal(state.walls.heights.read(0), 0xabcd);
  // Drawing and shape words are separate service words (step 259); aliases inside
  // the drawing words stay.
  state.draw.wallNext = 0x6789;
  assert.equal(state.shape.value, 0);
  assert.equal(state.draw.gridOffset, 0x6789);
});
