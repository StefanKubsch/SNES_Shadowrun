import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { matrixTextWindowState } from '../src/state/matrix-text.mjs';
import { resetTextWindow, queueText, typeText } from '../src/matrix/matrix-text.mjs';
for (const detached of [false, true]) {
  test(`matrix text preserves pointer wrap, bank word and stale reset fields (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachMatrix(mem.wram);
      detachSceneRoom(mem.wram);
    }
    const state = matrixTextWindowState(mem),
      m = { mem, wram: mem.wram };
    state.pointer = 0xffff;
    state.pointerBank = 0xab7e;
    state.textDelay = 77;
    state.memoryShown = 9;
    resetTextWindow(m);
    assert.equal(state.pointer, 0xffff);
    assert.equal(state.pointerBank, 0xab7e);
    assert.equal(state.textDelay, 77);
    assert.equal(state.memoryShown, 9);
    state.textBusy = 1;
    state.textDelay = 1;
    const original = mem.read8.bind(mem);
    mem.read8 = (at) => (at === 0x7effff ? 5 : at === 0x7e0000 ? 42 : original(at));
    assert.equal(typeText(m), true);
    assert.equal(state.pointer, 1);
    assert.equal(state.pointerBank, 0xab7e);
    assert.equal(state.textDelay, 42);
    assert.equal(state.textCursor, 0x802);
    assert.equal(state.dmaRecords, 0);
    state.textQueueEnd = 1;
    queueText(m, 0x7e4567, 0xcd7e);
    assert.equal(state.textQueueEnd, 5);
    assert.equal(state.readQueueAddress(1), 0x4567);
    assert.equal(state.readQueueBank(1), 0xcd7e);
  });
}
