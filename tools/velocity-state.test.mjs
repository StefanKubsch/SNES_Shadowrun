import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { velocityState } from '../src/state/velocity.mjs';
import {
  moveObjectTowardsObject,
  jumpObjectTowardsObject,
  jumpObjectTowardsPoint,
} from '../src/script/native-script-leaves.mjs';
const fixture = () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectStorage(mem.wram);
  const objects = objectTable(mem.wram),
    state = velocityState(mem.wram);
  // The velocities divide without a device: any hardware access fails the test.
  const a = {
    mem,
    busWrite(address) {
      throw new Error(`hardware write ${address}`);
    },
    busRead(address) {
      throw new Error(`hardware read ${address}`);
    },
  };
  return { mem, objects, state, a };
};
test('movement and object jumps retain workspace, axis order and wrapped divisor', () => {
  for (const [jump, wide] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    const { objects, state, a } = fixture();
    objects.x[0] = wide ? 0 : 100;
    objects.y[0] = wide ? 0 : 200;
    objects.height[0] = wide ? 0 : 300;
    objects.x[1] = wide ? 0x1000 : 68;
    objects.y[1] = wide ? 0 : 264;
    objects.height[1] = wide ? 0 : 284;
    state.objectArgument = 0;
    state.targetArgument = 2;
    const result = (jump ? jumpObjectTowardsObject : moveObjectTowardsObject)(a),
      divisor = wide ? 256 : jump ? 7 : 3;
    assert.equal(result, divisor);
    assert.deepEqual(
      [state.pointX, state.pointY, state.pointHeight],
      wide ? [0x1000, 0, 0] : [68, 264, 284],
    );
    assert.deepEqual(
      [state.signX, state.signY, state.signHeight, state.distanceX, state.distanceY],
      wide ? [0, 0, 0, 0x1000, 0] : [0xffff, 0, 0xffff, 32, 64],
    );
    assert.deepEqual(
      [state.objectArgument, state.halfDivisor, state.halving, state.targetArgument],
      [divisor, divisor >>> 1, jump ? 1 : 0, 2],
    );
    assert.deepEqual(
      [objects.velocityX[0], objects.velocityY[0], objects.velocityZ[0]],
      wide ? [0, 0, 128] : jump ? [0xfffc, 9, 1] : [0xfff6, 21, 0xfffb],
    );
  }
});
test('point jumps capture list/index before content and object after content', () => {
  const { mem, objects, state, a } = fixture(),
    reads = [];
  state.pointList.offset = 0x5000;
  state.pointList.bank = 0x7e;
  state.objectArgument = 0;
  state.targetArgument = 0x2000;
  objects.x[1] = 100;
  objects.y[1] = 200;
  objects.height[1] = 300;
  objects.velocityZ[0] = 77;
  objects.velocityZ[2] = 88;
  for (const [offset, value] of [
    [0, 17],
    [2, 66],
    [4, 71],
  ])
    mem.write16(0x7f1000 + offset, value);
  const originalRead = mem.read8.bind(mem);
  mem.read8 = (address) => {
    reads.push(address);
    if (address === 0x7f1000) {
      state.objectArgument = 2;
      state.targetArgument = 0xffff;
      state.pointList.offset = 0;
      state.pointList.bank = 0x80;
    }
    return originalRead(address);
  };
  assert.equal(jumpObjectTowardsPoint(a), 7);
  assert.deepEqual(reads, [0x7f1000, 0x7f1001, 0x7f1002, 0x7f1003, 0x7f1004, 0x7f1005]);
  assert.deepEqual(
    [objects.velocityX[1], objects.velocityY[1], objects.velocityZ[1]],
    [0xfffc, 9, 1],
  );
  assert.deepEqual([objects.velocityZ[0], objects.velocityZ[2]], [77, 88]);
  assert.deepEqual(
    [state.objectArgument, state.targetArgument, state.pointX, state.pointY, state.pointHeight],
    [7, 0xffff, 68, 264, 284],
  );
});
