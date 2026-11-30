import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseObjectGraphics, removeObject } from '../src/game/object-release.mjs';
import { haltObject, resumeObject } from '../src/game/object-halt.mjs';
import { releaseObjectGraphics as releaseNative } from '../src/script/native-object-release-direct.mjs';
import { haltObject as haltNative } from '../src/script/native-object-halt-set.mjs';
import { removeObject as removeNative } from '../src/script/native-object-release.mjs';
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../src/state/object-lifecycle.mjs';
import { detachObjectStorage, objectWord, setObjectWord } from '../src/state/objects.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { WAIT_HALTED } from '../src/script/scheduler.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';

function fixture(detached) {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    a = { mem, dataBank: 0x80 };
  if (detached) {
    detachObjectStorage(mem.wram);
    detachObjectWork(mem.wram);
    detachMatrix(mem.wram);
  }
  return { mem, a, state: objectLifecycleState(mem, a) };
}

for (const detached of [false, true]) {
  for (const native of [false, true]) {
    test(`graphics release retains its explicit target across caller changes (${detached}, ${native})`, () => {
      const { mem, a, state } = fixture(detached);
      state.objectArgument = native ? 0 : 2;
      state.freeCount = 0;
      state.freeHead = 8;
      state.writeNext(4, 6);
      state.writeNext(6, 0xffff);
      setObjectWord(mem, 'vramSlotHead', 0, 4);
      setObjectWord(mem, 'vramSlotCount', 0, 2);
      setObjectWord(mem, 'boxHeight', 0, 7);
      setObjectWord(mem, 'boxHeight', 2, 9);
      const readNext = state.readNext;
      state.readNext = (offset) => {
        state.objectArgument = 6;
        return readNext(offset);
      };
      const result = native ? releaseNative(a) : releaseObjectGraphics(mem, a, 0);
      assert.equal(result, native ? 6 : undefined);
      assert.equal(state.objectArgument, 6);
      assert.equal(state.slotsLeft, 0);
      assert.equal(state.freeCount, 2);
      assert.equal(state.freeHead, 6);
      assert.equal(readNext(6), 4);
      assert.equal(readNext(4), 8);
      assert.equal(objectWord(mem, 'vramSlotCount', 0), 0);
      assert.equal(objectWord(mem, 'vramSlotHead', 0), 0xffff);
      assert.equal(objectWord(mem, 'boxHeight', 0), 0);
      assert.equal(objectWord(mem, 'boxHeight', 2), 9);
    });

    test(`halt captures the object while returning live native caller state (${detached}, ${native})`, () => {
      const { mem, a, state } = fixture(detached);
      state.objectArgument = native ? 2 : 4;
      setObjectWord(mem, 'flags', 2, 0x80);
      setObjectWord(mem, 'task', 2, 0);
      let wait = 1;
      a.tasks = {
        wait(task) {
          assert.equal(task, 0);
          return wait;
        },
        setWait(task, value) {
          assert.equal(task, 0);
          wait = value;
          state.objectArgument = 6;
        },
      };
      assert.equal(native ? haltNative(a) : haltObject(a, 2), native ? 6 : undefined);
      assert.equal(objectWord(mem, 'flags', 2), 0x80 | LIFECYCLE_FLAGS.halted);
      assert.equal(objectWord(mem, 'flags', 4), 0);
      assert.equal(wait, 1 | WAIT_HALTED);
      assert.equal(state.objectArgument, 6);
      resumeObject(a, 2);
      assert.equal(objectWord(mem, 'flags', 2), 0x80);
      assert.equal(wait, 1);
    });
  }

  test(`removal rereads its target after graphics callbacks (${detached})`, () => {
    const { mem, a, state } = fixture(detached);
    state.objectArgument = 0;
    state.freeCount = 0;
    state.freeHead = 8;
    state.writeNext(4, 0xffff);
    setObjectWord(mem, 'kind', 0, 7);
    setObjectWord(mem, 'kind', 2, 9);
    setObjectWord(mem, 'vramSlotHead', 0, 4);
    setObjectWord(mem, 'vramSlotCount', 0, 1);
    state.drawIndex = 4;
    [0, 2, 4].forEach((value, index) => state.writeDraw(index * 2, value));
    const readNext = state.readNext;
    state.readNext = (offset) => {
      state.objectArgument = 2;
      return readNext(offset);
    };
    assert.equal(removeNative(a), 2);
    assert.equal(objectWord(mem, 'kind', 0), 7);
    assert.equal(objectWord(mem, 'kind', 2), 0xffff);
    assert.equal(objectWord(mem, 'vramSlotCount', 0), 0);
    assert.equal(state.drawIndex, 2);
    assert.deepEqual([0, 2, 4].map(state.readDraw), [0, 4, 4]);
  });

  for (const phase of [
    'first read',
    'rotation read',
    'rotation write',
    'read failure',
    'write failure',
  ]) {
    test(`explicit removal keeps its live subject and partial draw state (${detached}, ${phase})`, () => {
      const { mem, a, state } = fixture(detached);
      state.objectArgument = 6;
      let object = 0;
      const removal = {
          get object() {
            return object;
          },
        },
        failure = new Error(phase),
        readDraw = state.readDraw,
        writeDraw = state.writeDraw;
      setObjectWord(mem, 'kind', 0, 7);
      setObjectWord(mem, 'kind', 6, 9);
      state.drawIndex = 4;
      [0, 2, 4].forEach((value, index) => writeDraw(index * 2, value));
      state.readDraw = (index) => {
        if (phase === 'read failure' && index === 2) throw failure;
        if (phase === 'first read') object = 4;
        if (phase === 'rotation read' && index === 2) object = 2;
        return readDraw(index);
      };
      state.writeDraw = (index, value) => {
        if (phase === 'write failure') throw failure;
        writeDraw(index, value);
        if (phase === 'rotation write') object = 2;
      };
      if (phase.endsWith('failure'))
        assert.throws(
          () => removeObject(mem, a, removal),
          (error) => error === failure,
        );
      else removeObject(mem, a, removal);
      assert.equal(state.objectArgument, 6);
      assert.equal(objectWord(mem, 'kind', 0), 0xffff);
      assert.equal(objectWord(mem, 'kind', 6), 9);
      assert.equal(state.drawIndex, 2);
      assert.deepEqual(
        [0, 2, 4].map(readDraw),
        phase.startsWith('rotation') ? [0, 4, 4] : [0, 2, 4],
      );
    });
  }

  for (const noTask of [false, true]) {
    test(`halt retains partial flags when tasks are absent or fail (${detached}, ${noTask})`, () => {
      const { mem, a } = fixture(detached),
        failure = new Error('task lookup failed');
      setObjectWord(mem, 'flags', 2, 0x80);
      setObjectWord(mem, 'task', 2, noTask ? 0xffff : 0);
      Object.defineProperty(a, 'tasks', {
        get() {
          throw failure;
        },
      });
      if (noTask) haltObject(a, 2);
      else
        assert.throws(
          () => haltObject(a, 2),
          (error) => error === failure,
        );
      assert.equal(objectWord(mem, 'flags', 2), 0x80 | LIFECYCLE_FLAGS.halted);
    });
  }
}
