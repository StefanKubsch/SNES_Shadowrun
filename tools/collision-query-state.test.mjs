import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { collisionQueryState } from '../src/state/collision-query.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { lineOfSight } from '../src/game/line-of-sight.mjs';
import * as W from '../src/data/wram.mjs';

test(`collision queries read pointers and the collision owner, stopping outside a field`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachCollisionStorage(mem.wram);
  const state = collisionQueryState(mem);
  state.objectArgument = 12;
  assert.equal(state.action.offset, 12);
  state.action.bankWord = 0x128c;
  assert.equal(state.directionArgument, 0x128c);
  assert.equal(state.action.address, 0x8c000c);
  mem.write16(W.WRAM + W.COLLISION_BOX_X0 + 12, 0x2345);
  assert.equal(state.box(12).x0, 0x2345);
  mem.write16(W.COLLISION_BOX_OBJECT + 3, 0xabcd);
  assert.equal(state.readOwner(12), 0xabcd);
  // Unaligned and out-of-field offsets are unreachable over all rooms
  // (collision-capacity-audit.test.mjs) and stop the task.
  const stop = { reason: 'state_index_open' };
  assert.throws(() => state.box(7).x0, stop);
  assert.throws(() => state.readOwner(0xfbb0), stop);
  assert.throws(() => state.node(W.COLLISION_NODE_NEXT - W.COLLISION_NODE_BOX).next, stop);
  const room = roomTransitionState(mem.wram);
  room.sight.offset = 0xffff;
  room.sight.bank = 0x7e;
  mem.write8(0x7effff, 0);
  // Empty sight lists return before object or arithmetic-port access.
  assert.deepEqual(lineOfSight(mem, null, 0xffff, 0xffff), { blocked: false, lowBox: false });
});
