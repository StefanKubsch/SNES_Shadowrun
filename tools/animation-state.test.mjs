import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { animationState } from '../src/state/animation.mjs';
import {
  detachObjectStorage,
  setObjectWord,
  objectWord,
  readStateByte,
} from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { stepAnimationInPlace } from '../src/game/object-animation.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`animation end and upload guard preserve live aliases and partial writes (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachMatrix(mem.wram);
      detachObjectWork(mem.wram);
    }
    const state = animationState(mem.wram);
    for (const [name, value] of Object.entries({
      animationSpeed: 128,
      animationClock: 0,
      actionDirections: 1,
      frameRepeats: 1,
      frameCount: 0,
      selection: 5,
      task: 0xffff,
    }))
      setObjectWord(mem, name, 0, value);
    state.uploadIndex = 0xfffe;
    stepAnimationInPlace({ a: { mem } }, 0);
    assert.equal(state.clockSum, 128);
    assert.equal(objectWord(mem, 'animationSpeed', 0), 0);
    assert.equal(objectWord(mem, 'selection', 0), 0x8005);
    assert.equal(state.uploadIndex, 0xfffe);
    if (detached) {
      assert.equal(objectWork(mem.wram).clockSum[0], 128);
      assert.equal(mem.wram[0x20], 0);
      assert.equal(mem.wram[W.DP_VRAM_UPLOAD_INDEX], 0);
    }
    state.pointer.bankWord = 0x129b;
    assert.equal(state.tileCount, 0x12);
    state.reloadPicture.bankWord = 0x349c;
    assert.equal(state.reloadTiles, 0x34);
    state.reloadTiles = 0x5678;
    assert.equal(state.reloadPicture.bankWord, 0x789c);
    state.stream.bankWord = 0x128c;
    assert.equal(state.reloadPicture.offset & 0xff, 0x12);
    state.picture.bankWord = 0x459c;
    state.picture.bank = 0x9b;
    assert.equal(state.picture.bankWord, 0x459b);
    assert.equal(readStateByte(mem.wram, 0x38), 0x45);
    if (detached) {
      assert.equal(objectWork(mem.wram).pictureBank[0], 0x9b);
      assert.equal(mem.wram[0x37], 0);
    }
    const index = 0x2000 - W.VRAM_UPLOAD_ADDRESSES - 1;
    const job = state.job(index);
    job.source = 0x1234;
    job.bank = 0x8e;
    assert.throws(
      () => {
        job.address = 0x5678;
      },
      { taskBoundary: true, reason: 'object_slot_required', field: W.VRAM_UPLOAD_ADDRESSES, index },
    );
    assert.equal(mem.read16(W.WRAM + W.VRAM_UPLOAD_SOURCES + index), 0x1234);
    assert.equal(mem.read16(W.WRAM + W.VRAM_UPLOAD_BANKS + index), 0x8e);
  });

test('picture reload draw reads keep byte access and captured caller bank with index carry', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  const state = animationState(mem.wram),
    services = { dataBank: 0x7e },
    reads = [];
  mem.read8 = (at) => {
    reads.push(at);
    services.dataBank = 0x7f;
    return reads.length;
  };
  assert.equal(state.readDrawObject(mem, services, 0xffff), 0x0201);
  assert.deepEqual(reads, [0x7f14b1, 0x7f14b2]);
});
