import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../src/state/object-lifecycle.mjs';
import { releaseObjectGraphics, removeObject } from '../src/game/object-release.mjs';
import { haltObject, resumeObject } from '../src/game/object-halt.mjs';
import * as W from '../src/data/wram.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { scriptCallState } from '../src/state/script-calls.mjs';
for (const detached of [false, true])
  test(`object lifecycle retains free-list order, draw rotation and waiting parent (${detached})`, () => {
    const { mem, a } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    const state = objectLifecycleState(mem, a);
    state.objectArgument = 0;
    state.freeCount = 0xffff;
    state.freeHead = 8;
    state.writeNext(4, 6);
    state.writeNext(6, 0xffff);
    setObjectWord(mem, 'vramSlotHead', 0, 4);
    setObjectWord(mem, 'vramSlotCount', 0, 2);
    releaseObjectGraphics(mem, a, 0);
    assert.equal(state.freeHead, 6);
    assert.equal(state.readNext(6), 4);
    assert.equal(state.readNext(4), 8);
    assert.equal(state.freeCount, 1);
    assert.equal(state.slotsLeft, 0);
    assert.equal(objectWord(mem, 'vramSlotCount', 0), 0);
    assert.equal(objectWord(mem, 'animationClock', 0), LIFECYCLE_FLAGS.animationClockStart);
    state.objectArgument = 2;
    state.drawIndex = 4;
    [0, 2, 4].forEach((value, index) => state.writeDraw(index * 2, value));
    removeObject(mem, a, state.removal);
    assert.equal(state.drawIndex, 2);
    assert.deepEqual(
      [0, 2, 4].map((index) => state.readDraw(index)),
      [0, 4, 4],
    );
    const waits = new Map([
      [0, 0xffff],
      [2, 1],
    ]);
    a.tasks = {
      wait: (task) => waits.get(task),
      previous: () => 2,
      setWait: (task, value) => waits.set(task, value),
    };
    setObjectWord(mem, 'task', 2, 0);
    setObjectWord(mem, 'flags', 2, 0x80);
    haltObject(a, 2);
    assert.equal(waits.get(2), 0x1001);
    assert.equal(waits.get(0), 0xffff);
    resumeObject(a, 2);
    assert.equal(waits.get(2), 1);
    assert.equal(objectWord(mem, 'flags', 2), 0x80);
    const reads = [];
    mem.read16 = (at) => {
      reads.push(at);
      return 0x1234;
    };
    a.dataBank = 0x7e;
    assert.equal(state.readNext(0xffff), 0x1234);
    a.dataBank = 0x7f;
    assert.equal(state.readNext(0xffff), 0x1234);
    assert.deepEqual(reads, [
      0x7e0000 + W.VRAM_SLOT_NEXT + 0xffff,
      0x7f0000 + W.VRAM_SLOT_NEXT + 0xffff,
    ]);
  });

test('lifecycle caller fields follow late detachment and overlapping publications', () => {
  const { mem, a } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
    lifecycle = objectLifecycleState(mem, a),
    creation = objectCreationState(mem.wram),
    caller = scriptCallState(mem);
  lifecycle.objectArgument = 0x1234;
  lifecycle.slotsLeft = 0x5678;
  const owner = detachObjectWork(mem.wram);
  mem.wram.fill(0xee, 0, 2);
  mem.wram.fill(0xee, 0x17, 0x19);
  assert.equal(lifecycle.objectArgument, 0x1234);
  assert.equal(lifecycle.slotsLeft, 0x5678);
  creation.kind = 0xabcd;
  assert.equal(lifecycle.objectArgument, 0xabcd);
  lifecycle.slotsLeft = -2;
  assert.equal(owner.slotChange[0], 0xfffe);
  caller.setArgument(1, 0x2468);
  assert.equal(lifecycle.objectArgument, 0x68cd);
  caller.setArgument(0x16, 0x3579);
  assert.equal(lifecycle.slotsLeft, 0xff35);
  assert.equal(mem.wram[0], 0xee);
  assert.equal(mem.wram[0x17], 0xee);
});
