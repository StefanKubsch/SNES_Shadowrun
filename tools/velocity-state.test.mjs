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
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachObjectStorage(mem.wram);
    const objects = objectTable(mem.wram),
      state = velocityState(mem.wram),
      io = [];
    let dividend = 0,
      divisor = 1;
    const a = {
      mem,
      busWrite(address, value, width, site) {
        io.push(['write', address, value, width, site]);
        if (address === 0x4204) dividend = value;
        else if (address === 0x4206) divisor = value;
      },
      busRead(address, width, site) {
        io.push(['read', address, width, site]);
        return divisor === 0 ? 0xffff : Math.floor(dividend / divisor);
      },
    };
    return { mem, objects, state, io, a };
  };
  test(
    'movement and object jumps retain workspace, axis order and wrapped divisor (' + detached + ')',
    () => {
      for (const [jump, wide] of [
        [false, false],
        [true, false],
        [true, true],
      ]) {
        const { objects, state, io, a } = fixture();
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
        assert.deepEqual(
          io.filter(([kind]) => kind === 'read').map((row) => row.at(-1)),
          [0x808df2, 0x808e0f, 0x808e2c],
        );
        assert.deepEqual(
          io
            .filter(([kind, address]) => kind === 'write' && address === 0x4206)
            .map((row) => [row[2], row[3]]),
          Array(3).fill([divisor & 0xff, 1]),
        );
      }
    },
  );
  test(
    'point jumps capture list/index before content and object after content (' + detached + ')',
    () => {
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
      const originalWrite = a.busWrite;
      a.busWrite = (...args) => {
        if (args[3] === 0x808dcb) {
          state.objectArgument = 4;
          state.targetArgument = 6;
        }
        originalWrite(...args);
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
        [7, 6, 68, 264, 284],
      );
    },
  );
  test(
    'failed quotient leaves completed velocity and unpublished caller workspace (' + detached + ')',
    () => {
      const { objects, state, a } = fixture();
      objects.x[0] = 100;
      objects.y[0] = 200;
      objects.height[0] = 300;
      objects.x[1] = 68;
      objects.y[1] = 264;
      objects.height[1] = 284;
      objects.velocityX[0] = 77;
      objects.velocityY[0] = 88;
      state.objectArgument = 0;
      state.targetArgument = 2;
      const names = [
        'pointX',
        'pointY',
        'pointHeight',
        'signX',
        'signY',
        'signHeight',
        'distanceX',
        'distanceY',
        'halfDivisor',
        'halving',
      ];
      names.forEach((name) => {
        state[name] = 0x1234;
      });
      const originalRead = a.busRead;
      a.busRead = (...args) => {
        if (args[2] === 0x808e0f) throw new Error('quotient absent');
        return originalRead(...args);
      };
      assert.throws(() => jumpObjectTowardsObject(a), /quotient absent/);
      assert.deepEqual(
        [objects.velocityX[0], objects.velocityY[0], objects.velocityZ[0]],
        [77, 88, 0xfffe],
      );
      assert.equal(state.objectArgument, 0);
      assert.ok(names.every((name) => state[name] === 0x1234));
    },
  );
}
