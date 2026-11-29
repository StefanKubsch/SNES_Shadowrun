import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { staticGridState } from '../src/state/static-grid.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { buildCollisionGrid } from '../src/game/collision-grid.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`static grid keeps linked order, list cursors and unaligned owners (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachCollisionStorage(mem.wram);
    const state = staticGridState(mem.wram);
    state.objects.offset = 0x6000;
    state.objects.bank = 0x7e;
    state.room.actorsEnd.offset = 0x6100;
    state.room.actorsEnd.bank = 0x7e;
    // Two empty object lists, then a collision box and a script box in one cell.
    for (const start of [0x6100, 0x610d]) {
      mem.write8(W.WRAM + start, 1);
      for (let n = 0; n < 6; n++) mem.write16(W.WRAM + start + 1 + n * 2, 0);
    }
    mem.write16(W.WRAM + 0x611a, 42);
    mem.write8(W.WRAM + 0x611c, 0);
    buildCollisionGrid(mem, mem.wram);
    assert.equal(state.objects.offset, 0x6002);
    assert.equal(state.room.scriptList.offset, 0x610d);
    assert.equal(state.boxEnd, 24);
    assert.equal(state.nodeEnd, 4);
    assert.equal(state.readHead(0), 2);
    assert.equal(state.readHead(2), 0xffff);
    assert.deepEqual({ ...state.node(2) }, { boxOffset: 12, next: 0 });
    assert.deepEqual({ ...state.node(0) }, { boxOffset: 0, next: 0xffff });
    assert.equal(state.box(0).owner, 0);
    assert.equal(state.box(12).owner, 0xffff);
    state.box(3).owner = 0x1234;
    assert.equal(mem.read16(W.COLLISION_BOX_OBJECT), 0x1234);
    state.box(4).owner = 0xabcd;
    assert.equal(mem.read16(W.COLLISION_BOX_OBJECT + 1), 0xabcd);
    state.box(7).x0 = 0x5678;
    assert.equal(mem.read16(W.WRAM + W.COLLISION_BOX_X0 + 7), 0x5678);
    // The first out-of-span box still aliases the following node table.
    const overflow = W.COLLISION_NODE_BOX - W.COLLISION_BOX_X0;
    state.box(overflow).x0 = 0x9abc;
    assert.equal(state.node(0).boxOffset, 0x9abc);
    // A damaged box offset can carry the owner store out of bank 7F. Preserve
    // the source's byte calls through the bus rather than dropping the writes.
    const writes = [];
    state.writeOwner({ write8: (address, value) => writes.push([address, value]) }, 0xfbb0, 0x1234);
    assert.deepEqual(writes, [
      [0x802100, 0x34],
      [0x802101, 0x12],
    ]);
  });
