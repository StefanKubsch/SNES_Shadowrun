import test from 'node:test';
import assert from 'node:assert/strict';
import { clampToCameraBox } from '../src/game/camera-box.mjs';
import { cameraBoundsContent } from '../src/content/camera-bounds.mjs';
import { cameraState } from '../src/state/camera.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const mem = blankMemory(),
      state = cameraState(mem.wram);
    if (detached) {
      detachCameraMaps(mem.wram);
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
    }
    mem.write16(W.WRAM + W.CAMERA_BOX, 0xffff);
    mem.write8(W.WRAM + W.CAMERA_BOX_BANK, 0x7e);
    state.projectedX = 0x400;
    state.projectedY = 0x940;
    state.axisA = 99;
    state.axisB = 88;
    state.clampedLimit = 77;
    return { mem, state };
  };
  test(`camera bounds refetch the sentinel field and keep the last selected limit (${detached})`, () => {
    const { mem, state } = fixture(),
      reads = [];
    let first = true;
    mem.read8 = (at) => {
      reads.push(at);
      if (at === 0x7f0000 && first) {
        first = false;
        return 0;
      }
      return (
        new Map([
          [0x7f0000, 12],
          [0x7f0002, 10],
          [0x7f0004, 20],
          [0x7f0006, 30],
        ]).get(at) ?? 0
      );
    };
    clampToCameraBox(mem, mem.wram);
    assert.deepEqual(
      reads,
      [
        0x7f0000, 0x7f0001, 0x7f0000, 0x7f0001, 0x7f0002, 0x7f0003, 0x7f0004, 0x7f0005, 0x7f0006,
        0x7f0007,
      ],
    );
    assert.deepEqual([state.axisA, state.axisB, state.clampedLimit], [10, 20, 5]);
    assert.deepEqual([state.projectedX, state.projectedY], [0x428, 0x904]);
    assert.equal(state.boxAddress, 0x7effff);
    if (detached) assert.equal(mem.wram[0x3e], 0);
  });
  test(`failed camera maximum read retains only the published prefix (${detached})`, () => {
    const { mem, state } = fixture(),
      reads = [];
    mem.read8 = (at) => {
      reads.push(at);
      if (at === 0x7f0002) throw new Error('maximum failed');
      return 0;
    };
    assert.throws(() => clampToCameraBox(mem, mem.wram), /maximum failed/);
    assert.deepEqual(reads, [0x7f0000, 0x7f0001, 0x7f0000, 0x7f0001, 0x7f0002]);
    assert.deepEqual([state.axisA, state.axisB, state.doubleY, state.clampedLimit], [0, 0, 0, 0]);
    assert.deepEqual([state.projectedX, state.projectedY], [0x400, 0x940]);
    assert.equal(state.boxAddress, 0x7effff);
  });
  test(`disabled and sentinel camera bounds preserve their distinct early exits (${detached})`, () => {
    const { mem, state } = fixture(),
      reads = [];
    mem.write16(W.WRAM + W.CAMERA_BOX_HIGH, 0);
    mem.read8 = () => {
      throw new Error('disabled content read');
    };
    clampToCameraBox(mem, mem.wram);
    assert.deepEqual([state.axisA, state.axisB, state.clampedLimit], [99, 88, 77]);
    mem.write16(W.WRAM + W.CAMERA_BOX_HIGH, 0x7eff);
    mem.read8 = (at) => {
      reads.push(at);
      return 0xff;
    };
    clampToCameraBox(mem, mem.wram);
    assert.deepEqual(reads, [0x7f0000, 0x7f0001]);
    assert.deepEqual([state.axisA, state.axisB, state.clampedLimit], [0, 0, 0]);
  });
  test(`named camera limits retain minimum, maximum equality and unchanged results (${detached})`, () => {
    for (const [limits, expected] of [
      [
        [4, 10, 0, 10],
        [4, 0, 1],
      ],
      [
        [0, 0, 0, 10],
        [0, 0, 3],
      ],
      [
        [0, 10, 0, 0],
        [0, 0, 7],
      ],
      [
        [0, 10, 0, 10],
        [0, 0, 0],
      ],
    ]) {
      const { mem, state } = fixture();
      mem.read8 = (at) => {
        const offset = at - 0x7f0000;
        return offset & 1 ? 0 : limits[offset / 2];
      };
      clampToCameraBox(mem, mem.wram);
      assert.deepEqual([state.axisA, state.axisB, state.clampedLimit], expected);
    }
  });
}

test('camera content caches only the last view and keeps old views bound to their source', () => {
  const reads = [],
    mem = {
      read8(at) {
        reads.push(at);
        return at & 0xff;
      },
    },
    original = cameraBoundsContent(mem, 0xfffffe);
  assert.deepEqual(reads, []);
  assert.equal(cameraBoundsContent(mem, 0xfffffe), original);
  assert.equal(original.minimumA, 0xff);
  assert.deepEqual(reads, [0xffffff, 0]);
  const other = cameraBoundsContent(mem, 0x1234);
  assert.notEqual(other, original);
  assert.equal(other.minimumA, 0x3635);
  reads.length = 0;
  mem.read8 = (at) => {
    reads.push(at);
    return 0x12;
  };
  assert.equal(original.minimumA, 0x1212);
  assert.deepEqual(reads, [0xffffff, 0]);
});
