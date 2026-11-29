import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { topicState } from '../src/state/topics.mjs';
import { dialogState } from '../src/state/dialog.mjs';
import { addTopic, isTopicKnown, markTopic } from '../src/game/topic-list.mjs';

for (const detached of [false, true]) {
  const memory = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachSceneRoom(mem.wram);
    return mem;
  };
  test(`topics retain sorted insertion, displaced flags and duplicate exits (${detached})`, () => {
    const mem = memory(),
      state = topicState(mem),
      dialog = dialogState(mem);
    [3, 7, 255].forEach((value, i) => state.write(i, value));
    [0x12, 255, 0x34, 0x56].forEach((value, i) => state.writeFlag(i, value));
    state.argument = 5;
    addTopic(mem);
    assert.deepEqual([0, 1, 2, 3].map(state.read), [3, 5, 7, 255]);
    assert.deepEqual([0, 1, 2, 3].map(state.readFlag), [0x12, 0, 255, 0x56]);
    assert.equal(state.shiftFlags, 0x34);
    assert.equal(state.nextFlags, 0x34);
    assert.equal(dialog.topic(1), 5);
    markTopic(mem, 5);
    assert.equal(dialog.topicFlag(1), 255);
    assert.equal(isTopicKnown(mem, 7), 0xffff);
    assert.equal(isTopicKnown(mem, 8), 0);
    addTopic(mem);
    assert.equal(state.shiftFlags, 0x34);
    assert.equal(dialog.topic(0x1000000), undefined);
    assert.equal(state.read(0x1000000), 3);
  });

  test(`the 51st retained topic still overwrites the first flag (${detached})`, () => {
    const mem = memory(),
      state = topicState(mem);
    for (let i = 0; i < 50; i++) state.write(i, i);
    state.write(50, 255);
    state.writeFlag(0, 0x80);
    state.argument = 50;
    addTopic(mem);
    assert.equal(state.read(50), 50);
    assert.equal(state.readFlag(0), 255);
    assert.equal(state.read(51), 255);
  });
}
