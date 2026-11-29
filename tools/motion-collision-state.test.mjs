import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { movingGridState } from '../src/state/moving-grid.mjs';
import { motionCollisionState } from '../src/state/motion-collision.mjs';
import { heightCells, upperXEdge } from '../src/game/object-collision.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  test(`motion collision retains static object and player filters (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachCollisionStorage(mem.wram);
    }
    const objects = objectTable(mem.wram),
      grid = movingGridState(mem.wram);
    objects.x[0] = 4;
    objects.y[0] = 4;
    objects.boxHeight[0] = 10;
    objects.flags[0] = 3;
    const box = grid.box(0);
    box.x0 = 0;
    box.y0 = 0;
    box.x1 = 2;
    box.y1 = 2;
    box.bottom = 0;
    box.top = 5;
    grid.node(0).boxOffset = 0;
    grid.node(0).next = 0x8000;
    mem.write16(W.WRAM + W.STATIC_CELL_HEADS, 0);
    grid.writeHead(0, 0x8000);
    grid.writeOwner(0, 2);
    assert.deepEqual(heightCells(mem.wram, 0), { height: 64, free: false });
    objects.flags[0] = 0;
    assert.deepEqual(heightCells(mem.wram, 0), { height: 0, free: true });
    grid.writeOwner(0, 0);
    assert.deepEqual(upperXEdge(mem.wram, 0), { height: 5, free: false });
    mem.write16(W.WRAM + W.STATIC_CELL_HEADS, 0x8000);
    grid.writeHead(0, 0);
    assert.deepEqual(heightCells(mem.wram, 0), { height: 0, free: true });
    grid.writeOwner(0, 2);
    mem.write16(W.WRAM + W.PLAYER_OBJECT, 2);
    objects.flags[0] = 3;
    assert.deepEqual(heightCells(mem.wram, 0), { height: 0, free: true });
    objects.flags[0] = 0;
    assert.deepEqual(heightCells(mem.wram, 0), { height: 5, free: false });
  });
  test(`motion collision retains unaligned fields and owner bound (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachCollisionStorage(mem.wram);
    const state = motionCollisionState(mem.wram);
    mem.write16(W.WRAM + W.COLLISION_BOX_X0 + 1, 0x1234);
    assert.equal(state.box(1).x0, 0x1234);
    const last = (0x20000 - (W.COLLISION_BOX_OBJECT - W.WRAM) - 2) * 4;
    mem.write16(0x7ffffe, 0xabcd);
    assert.equal(state.owner(last + 3), 0xabcd);
    assert.throws(() => state.owner(last + 4), { reason: 'collision_box_required' });
  });
}
