import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { movingGridState } from '../src/state/moving-grid.mjs';
import { detachCollisionStorage } from '../src/state/collision.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { moveAndAnimateInPlace } from '../src/game/object-motion.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`moving grid keeps reverse insertion and bytewise buffer wrap (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachCollisionStorage(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = movingGridState(mem.wram);
    mem.write16(W.WRAM + W.DRAW_LIST_INDEX, 2);
    for (const slot of [0, 2]) {
      mem.write16(W.WRAM + W.DRAW_LIST + slot, slot);
      setObjectWord(mem, 'flags', slot, W.OBJECT_IN_GRID | W.OBJECT_HALTED);
      setObjectWord(mem, 'boxHeight', slot, 1);
    }
    moveAndAnimateInPlace({ a: { mem } });
    assert.equal(state.readHead(0), 2);
    assert.equal(state.node(0).boxOffset, W.MOVING_BOX_FIRST);
    assert.equal(state.node(2).boxOffset, W.MOVING_BOX_FIRST + W.COLLISION_BOX_BYTES);
    assert.equal(state.node(2).next, 0);
    assert.equal(state.nextNode, 4);
    assert.equal(state.boxOffset, W.MOVING_BOX_FIRST + 2 * W.COLLISION_BOX_BYTES);
    state.columnX1 = 0xabcd;
    state.frameBank = 0x8c;
    assert.equal(state.columnX1, 0xab00);
    state.writeOwner(0xfbb0, 0x1234);
    assert.equal(mem.read16(W.WRAM + 0x2100), 0x1234);
    const offset = 0x20000 - W.COLLISION_NODE_BOX - 1;
    state.node(offset).boxOffset = 0x5678;
    assert.equal(mem.read8(0x7fffff), 0x78);
    assert.equal(mem.read8(W.WRAM), 0x56);
  });
