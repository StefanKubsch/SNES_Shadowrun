import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { matrixTextWindowState } from '../src/state/matrix-text.mjs';
import { resetTextWindow, queueText, typeText } from '../src/matrix/matrix-text.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import { toWram } from './to-wram.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import * as W from '../src/data/wram.mjs';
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

test('Matrix ring follows late owners and preserves damaged cursor overlaps', () => {
  const reference = blankMemory(),
    raw = workspaceMemory(reference.wram),
    mem = blankMemory(),
    state = matrixTextWindowState(mem);
  const owner = detachMatrix(mem.wram);
  state.writeQueueAddress(28, 0x12345);
  state.writeQueueBank(28, 0xab7f);
  raw.write16Bank0(W.MATRIX_TEXT_QUEUE + 28, 0x2345);
  raw.write16Bank0(W.MATRIX_TEXT_QUEUE_BANK + 28, 0xab7f);
  assert.equal(owner.textQueueAddresses[7], 0x2345);
  assert.equal(owner.textQueueBanks[7], 0xab7f);
  owner.textQueueAddresses[7] = 0x5678;
  raw.write16Bank0(W.MATRIX_TEXT_QUEUE + 28, 0x5678);
  assert.equal(state.readQueueAddress(28), 0x5678);
  assert.equal(state.readQueueBank(28), 0xab7f);
  assert.equal(mem.wram[W.MATRIX_TEXT_QUEUE + 28], 0);
  for (const offset of [-4, -1, 0, 1, 2, 4, 28, 30, 32, 0xffff]) {
    const value = (0x1234 + offset) & 0xffff;
    state.writeQueueAddress(offset, value);
    raw.write16Bank0(W.MATRIX_TEXT_QUEUE + offset, value);
    state.writeQueueBank(offset, value ^ 0xabcd);
    raw.write16Bank0(W.MATRIX_TEXT_QUEUE_BANK + offset, value ^ 0xabcd);
    assert.equal(state.readQueueAddress(offset), raw.read16Bank0(W.MATRIX_TEXT_QUEUE + offset));
    assert.equal(state.readQueueBank(offset), raw.read16Bank0(W.MATRIX_TEXT_QUEUE_BANK + offset));
  }
  assert.deepEqual(toWram(mem), toWram(reference));
});
