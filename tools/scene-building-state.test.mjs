import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { sceneBuildingState } from '../src/state/scene-building.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { drawSceneShapes } from '../src/game/scene-load.mjs';

for (const detached of [false, true])
  test(`shape state retains cross-bank reads and low-word cursor wrap (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachSceneRoom(mem.wram);
    const state = sceneBuildingState(mem.wram);
    state.record.offset = 0xffff;
    state.record.bank = 0x7e;
    state.count = 1;
    mem.write16(0x7effff, 0);
    mem.write16(0x7f0001, 7);
    state.writeGrid(2, 0x1234);
    drawSceneShapes(mem, mem.wram);
    assert.equal(state.readGrid(0), 7);
    assert.equal(state.readGrid(2), 0);
    assert.equal(state.record.offset, 3);
    assert.equal(state.record.bank, 0x7e);
    assert.equal(state.count, 0);
    assert.equal(state.shape.cells, 0xffff);
    // Width and cells share the older layer workspace; unaligned grid words still
    // use the same byte owners rather than a rounded array index.
    state.writeGrid(1, 0xabcd);
    assert.equal(state.readGrid(0), 0xcd07);
    assert.equal(state.readGrid(2), 0xab);
  });
