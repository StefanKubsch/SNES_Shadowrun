import test from 'node:test';
import assert from 'node:assert/strict';
import { turnObjectTo, selectObjectAnimationFor } from '../src/game/object-turn.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';

for (const detached of [false, true]) {
  function fixture() {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    return { mem, state: objectActionState(mem.wram) };
  }
  test(`named turn normalizes caller values and leaves unchanged/no-selection paths alone (${detached})`, () => {
    const { mem, state } = fixture();
    setObjectWord(mem, 'direction', 2, 5);
    setObjectWord(mem, 'selection', 2, 0xffff);
    state.directions = 0x1234;
    mem.read8 = () => assert.fail('these paths must not read action records');
    assert.equal(turnObjectTo(mem, 0x10002, 0x10005), 2);
    assert.equal(turnObjectTo(mem, 2, 7), 2);
    assert.equal(objectWord(mem, 'direction', 2), 7);
    assert.equal(state.directions, 0x1234);
    assert.equal(state.actionArgument, 7);
    setObjectWord(mem, 'selection', 2, 2);
    assert.equal(selectObjectAnimationFor(mem, 2, 2), 2);
  });
  test(`selection result retains entry publication and a failed record read keeps its prefix (${detached})`, () => {
    const { mem, state } = fixture();
    setObjectWord(mem, 'kind', 2, 0x0b);
    setObjectWord(mem, 'selection', 2, 0xffff);
    const failure = new Error('record unavailable');
    let reads = 0;
    mem.read8 = () => {
      reads++;
      if (reads <= 2) return reads === 1 ? 0x34 : 0x12;
      throw failure;
    };
    assert.throws(
      () => selectObjectAnimationFor(mem, 2, 2),
      (error) => error === failure,
    );
    assert.equal(objectWord(mem, 'selection', 2), 2);
    assert.equal(state.actorArgument, 0x1238);
    assert.equal(state.entryBank, 0x8c);
    assert.equal(state.recordBank, 0x8c);
    assert.equal(state.directionsBank, 0x8c);
  });
  test(`named selection and turn return the entry cursor after successful record selection (${detached})`, () => {
    const { mem, state } = fixture();
    setObjectWord(mem, 'kind', 2, 0x0b);
    setObjectWord(mem, 'selection', 2, 0xffff);
    const selected = selectObjectAnimationFor(mem, 2, 0);
    assert.equal(selected, state.entry);
    assert.notEqual(selected, 2);
    setObjectWord(mem, 'frameCount', 2, 0);
    setObjectWord(mem, 'direction', 2, 1);
    const turned = turnObjectTo(mem, 2, 3);
    assert.equal(turned, state.entry);
    assert.notEqual(turned, 2);
    assert.equal(objectWord(mem, 'direction', 2), 3);
    assert.equal(objectWord(mem, 'selection', 2), 0);
  });
}
