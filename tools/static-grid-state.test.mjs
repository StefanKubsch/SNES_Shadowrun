import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { staticGridState } from '../src/state/static-grid.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { buildCollisionGrid } from '../src/game/collision-grid.mjs';
import * as W from '../src/data/wram.mjs';

test(`static grid keeps linked order, list cursors and owners three bytes apart`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachCollisionStorage(mem.wram);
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
  state.box(24).owner = 0x1234;
  assert.equal(mem.read16(W.COLLISION_BOX_OBJECT + 6), 0x1234);
  state.writeOwner(36, 0xabcd);
  assert.equal(mem.read16(W.COLLISION_BOX_OBJECT + 9), 0xabcd);
  state.box(24).x0 = 0x5678;
  assert.equal(mem.read16(W.WRAM + W.COLLISION_BOX_X0 + 24), 0x5678);
  // Over all rooms static boxes end before the moving ones (collision-capacity-audit
  // .test.mjs); an unaligned or out-of-field offset stops the task.
  const stop = { reason: 'state_index_open' };
  assert.throws(() => (state.box(7).x0 = 1), stop);
  assert.throws(() => (state.box(W.COLLISION_NODE_BOX - W.COLLISION_BOX_X0).x0 = 1), stop);
  assert.throws(() => state.writeOwner(0xfbb0, 0x1234), stop);
});
