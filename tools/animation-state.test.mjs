import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { animationState } from '../src/state/animation.mjs';
import { setUploadRecordWord } from '../src/platform/transfer-buffers.mjs';
import {
  detachObjectStorage,
  setObjectWord,
  objectWord,
  readStateByte,
  writeStateWord,
} from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { stepAnimationInPlace } from '../src/game/object-animation.mjs';
import * as W from './original-wram.mjs';

test(`animation end and upload guard preserve live aliases and partial writes`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectStorage(mem.wram);
  detachMatrix(mem.wram);
  detachObjectWork(mem.wram);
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
  assert.equal(objectWork(mem.wram).clockSum[0], 128);
  assert.equal(mem.wram[0x20], 0);
  assert.equal(mem.wram[W.DP_PICTURE_UPLOAD_INDEX], 0);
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
  assert.equal(objectWork(mem.wram).pictureBank[0], 0x9b);
  assert.equal(mem.wram[0x37], 0);
  // The last of the 64 upload records; the records use the Matrix owner's storage.
  setUploadRecordWord(mem.wram, 'sources', 126, 0x1234);
  setUploadRecordWord(mem.wram, 'addresses', 126, 0x56);
  assert.equal(mem.read16(W.WRAM + W.PICTURE_UPLOAD_SOURCES + 126), 0x1234);
  assert.equal(mem.read16(W.WRAM + W.PICTURE_UPLOAD_SLOTS + 126), 0x56);
  // Past the records, or at an odd offset, the task stops.
  const stop = { reason: 'state_index_open' };
  assert.throws(() => setUploadRecordWord(mem.wram, 'sources', 128, 1), stop);
  assert.throws(() => setUploadRecordWord(mem.wram, 'sources', 1, 1), stop);
});

test('picture reload draw reads carry the caller bank index into the named work RAM word', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  const state = animationState(mem.wram),
    services = { dataBank: 0x7e },
    reads = [];
  mem.read8 = (at) => reads.push(at);
  // 7E:14B2 + FFFF carries to 7F:14B1, work RAM 1:14B1 and 1:14B2.
  writeStateWord(mem.wram, 0x114b1, 0x0201);
  assert.equal(state.readDrawObject(mem, services, 0xffff), 0x0201);
  assert.deepEqual(reads, []);
});
