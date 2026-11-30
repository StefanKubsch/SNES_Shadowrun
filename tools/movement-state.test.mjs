import { detachObjectWork } from '../src/state/object-work.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { movementState, MOVEMENT_FLAGS } from '../src/state/movement.mjs';
import { walkTowardsTarget } from '../src/game/object-target.mjs';
import { moveObject } from '../src/game/object-move.mjs';
for (const detached of [false, true]) {
  test(`target movement keeps blocked axis and live turn arguments (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    const objects = objectTable(mem.wram),
      state = movementState(mem.wram);
    objects.x[0] = 100;
    objects.y[0] = 100;
    objects.motionX[0] = 80;
    objects.motionY[0] = 140;
    objects.motionMode[0] = 1;
    objects.motionActive[0] = 1;
    objects.flags[0] = MOVEMENT_FLAGS.blocked;
    let calls = 0;
    walkTowardsTarget({ mem }, 0, () => {
      calls++;
      assert.equal(state.objectArgument, 0);
      assert.equal(state.directionArgument, 0);
      assert.equal(state.negativeX, 0xffec);
      assert.equal(state.negativeY, 0);
      assert.equal(state.distanceX, 20);
      assert.equal(state.distanceY, 40);
      state.directionArgument = 6;
    });
    assert.equal(calls, 1);
    assert.equal(objects.motionActive[0], 30);
    assert.equal(objects.velocityX[0], 0);
    assert.equal(objects.velocityY[0], 2);
    assert.equal(state.directionArgument, 6);
  });
  test(`movement preserves floor and wrapped draw depth (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachObjectStorage(mem.wram);
    const objects = objectTable(mem.wram);
    objects.x[0] = 0xfffe;
    objects.y[0] = 4;
    objects.height[0] = 0x100;
    objects.flags[0] = MOVEMENT_FLAGS.falls | MOVEMENT_FLAGS.blocked;
    moveObject(mem.wram, { mem }, 0);
    assert.equal(objects.height[0], 0x100);
    assert.equal(objects.velocityZ[0], 0);
    assert.equal(objects.diagonal[0], 1);
    assert.equal(objects.flags[0] & MOVEMENT_FLAGS.blocked, 0);
  });
}
