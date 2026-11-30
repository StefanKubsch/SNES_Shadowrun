import test from 'node:test';
import assert from 'node:assert/strict';
import { createObjectAt, prepareObjectAt } from '../src/game/object-create.mjs';
import { objectCreationState, LAST_CREATION_SLOT } from '../src/state/object-creation.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachObjectStorage, objectWord, setObjectWord } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { OBJECT_LIST_FIELDS } from '../src/state/object-lists.mjs';
import { createObjectNative } from '../src/script/native-object-create.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  function fixture() {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
      detachMatrix(mem.wram);
    }
    return { mem, a: { mem, dataBank: 0x80 }, state: objectCreationState(mem.wram) };
  }

  test(`explicit creation returns the input kind when no slot is free (${detached})`, () => {
    const { mem, a, state } = fixture();
    state.drawIndex = 0xfffe;
    mem.read8 = () => assert.fail('a full object table must not read kind content');
    const result = createObjectAt(mem, a, { kind: 5, x: 11, y: 12, height: 13, script: 0xffff });
    assert.equal(result, 5);
    assert.equal(state.x, 11);
    assert.equal(state.drawIndex, 0xfffe);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0);
  });

  test(`creation result follows append publication instead of the retained allocated slot (${detached})`, () => {
    const { mem, a, state } = fixture();
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    state.drawIndex = 0xfffe;
    a.tasks = {
      append(script) {
        assert.equal(script, 0);
        assert.equal(state.kind, LAST_CREATION_SLOT);
        state.kind = 2;
        return 6;
      },
    };
    const result = createObjectAt(mem, a, { kind: 5, x: 0x4001, y: 2, height: 3, script: 0 });
    assert.equal(result, 2);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 5);
    assert.equal(objectWord(mem, 'x', LAST_CREATION_SLOT), 4);
    assert.equal(objectWord(mem, 'task', LAST_CREATION_SLOT), 0);
    assert.equal(objectWord(mem, 'task', result), 6);
  });

  test(`creation request reads retain publication order and stop before allocation on failure (${detached})`, () => {
    const { mem, a, state } = fixture();
    state.y = 9;
    state.drawIndex = 0xfffe;
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    const failure = new Error('position unavailable');
    assert.throws(
      () =>
        createObjectAt(mem, a, {
          kind: 5,
          get x() {
            assert.equal(state.kind, 5);
            return 11;
          },
          get y() {
            assert.equal(state.x, 11);
            throw failure;
          },
          get height() {
            throw new Error('later arguments must not be read');
          },
        }),
      (error) => error === failure,
    );
    assert.equal(state.kind, 5);
    assert.equal(state.x, 11);
    assert.equal(state.y, 9);
    assert.equal(state.drawIndex, 0xfffe);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0xffff);
  });
  test(`prepared creation delays allocation and consumes intervening live caller changes (${detached})`, () => {
    const { mem, a, state } = fixture();
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    state.drawIndex = 0xfffe;
    const command = prepareObjectAt(mem, { kind: 5, x: 1, y: 2, height: 3, script: 0xffff });
    assert.equal(state.kind, 5);
    assert.equal(state.drawIndex, 0xfffe);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0xffff);
    state.kind = 7;
    assert.equal(command.create(a), LAST_CREATION_SLOT);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 7);
    assert.equal(state.drawIndex, 0);
  });

  test(`draw publication can replace the script before argument collection (${detached})`, () => {
    const { mem, a, state } = fixture();
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    // The damaged index reaches caller word 08 through the next bank's mirror.
    state.drawIndex = (8 - OBJECT_LIST_FIELDS.draw - 2) & 0xffff;
    const calls = [];
    a.tasks = {
      append(script, args) {
        calls.push({ script, args });
        state.kind = 2;
        return 6;
      },
    };
    assert.equal(createObjectAt(mem, a, { kind: 5, x: 1, y: 2, height: 3, script: 0xffff }), 2);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].script, LAST_CREATION_SLOT);
    assert.equal(objectWord(mem, 'task', 2), 6);
    assert.equal(objectWord(mem, 'task', LAST_CREATION_SLOT), 0);
  });

  for (const phase of ['content', 'draw', 'append']) {
    test(`creation retains completed writes after ${phase} failure (${detached})`, () => {
      const { mem, a, state } = fixture();
      setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
      setObjectWord(mem, 'task', LAST_CREATION_SLOT, 0x1234);
      state.drawIndex = 0xfffe;
      const failure = new Error(`${phase} unavailable`);
      a.tasks = {
        append() {
          state.kind = 2;
          throw failure;
        },
      };
      if (phase === 'content')
        mem.read8 = () => {
          throw failure;
        };
      if (phase === 'draw')
        mem.write16 = () => {
          throw failure;
        };
      assert.throws(
        () => createObjectAt(mem, a, { kind: 5, x: 1, y: 2, height: 3, script: 0 }),
        (error) => error === failure,
      );
      assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 5);
      assert.equal(objectWord(mem, 'x', LAST_CREATION_SLOT), 4);
      assert.equal(objectWord(mem, 'task', LAST_CREATION_SLOT), 0x1234);
      assert.equal(state.kind, phase === 'append' ? 2 : LAST_CREATION_SLOT);
      assert.equal(state.drawIndex, phase === 'content' ? 0xfffe : 0);
    });
  }

  for (const native of [false, true]) {
    for (const bindingFails of [false, true]) {
      test(`creation completion follows the binding write (${detached}, ${native}, ${bindingFails})`, () => {
        const { mem, a, state } = fixture();
        setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
        state.drawIndex = 0xfffe;
        const target = 0x10000 - W.OBJECT_TASK,
          failure = new Error('binding failed'),
          command = prepareObjectAt(mem, { kind: 5, x: 1, y: 2, height: 3, script: 0 });
        a.tasks = {
          append() {
            state.kind = target;
            return 6;
          },
        };
        if (bindingFails)
          mem.write16 = (at, value) => {
            if (at === 0x810000) throw failure;
            VmMemory.prototype.write16.call(mem, at, value);
          };
        const create = () => (native ? createObjectNative(a) : command.create(a));
        if (bindingFails) {
          assert.throws(create, (error) => error === failure);
          assert.equal(command.result, target);
        } else {
          assert.equal(create(), 6);
          assert.equal(command.result, 6);
        }
        assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 5);
        assert.equal(objectWord(mem, 'task', LAST_CREATION_SLOT), 0);
      });
    }
  }
  for (const allocated of [false, true]) {
    test(`native creation returns completion without starting a task (${detached}, ${allocated})`, () => {
      const { mem, a, state } = fixture();
      if (allocated) setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
      state.drawIndex = 0xfffe;
      prepareObjectAt(mem, { kind: 5, x: 1, y: 2, height: 3, script: 0xffff });
      Object.defineProperty(a, 'tasks', {
        get() {
          throw new Error('task provider must not be used');
        },
      });
      assert.equal(createObjectNative(a), allocated ? LAST_CREATION_SLOT : 5);
      assert.equal(state.drawIndex, allocated ? 0 : 0xfffe);
    });
  }
}
