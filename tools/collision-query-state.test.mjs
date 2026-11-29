import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { collisionQueryState } from '../src/state/collision-query.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { lineOfSight } from '../src/game/line-of-sight.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`collision queries preserve pointer and long-owner bus reads (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachCollisionStorage(mem.wram);
    const state = collisionQueryState(mem);
    state.objectArgument = 12;
    assert.equal(state.action.offset, 12);
    state.action.bankWord = 0x128c;
    assert.equal(state.directionArgument, 0x128c);
    assert.equal(state.action.address, 0x8c000c);
    mem.write16(W.WRAM + W.COLLISION_BOX_X0 + 7, 0x2345);
    assert.equal(state.box(7).x0, 0x2345);
    const reads = [],
      read = mem.read16.bind(mem);
    mem.read16 = (address) => {
      reads.push(address);
      return address === 0x802100 ? 0xabcd : read(address);
    };
    assert.equal(state.readOwner(0xfbb0), 0xabcd);
    assert.equal(reads.at(-1), 0x802100);
    const room = roomTransitionState(mem.wram);
    room.sight.offset = 0xffff;
    room.sight.bank = 0x7e;
    mem.write8(0x7effff, 0);
    // Empty sight lists return before object or arithmetic-port access.
    assert.deepEqual(lineOfSight(mem, null, 0xffff, 0xffff), { blocked: false, lowBox: false });
  });
