import { sharedObjectRecords } from '../src/platform/shared-object-records.mjs';
import { uploadRecordWord, setUploadRecordWord } from '../src/platform/transfer-buffers.mjs';
import {
  FRAME_REQUEST_FIELDS,
  detachFrameRequests,
  frameRequests,
  MATRIX_COPIES_PENDING,
} from '../src/platform/frame-requests.mjs';
import { WINDOW_TEXT_FIELDS } from '../src/state/windows-text.mjs';
import {
  TRANSFER_BUFFER_FIELDS,
  detachTransferBuffers,
} from '../src/platform/transfer-buffers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MATRIX_FIELDS, matrixState, detachMatrix } from '../src/state/matrix.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { storageContract, blankMemory, WRAM } from './state-storage-contract.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { toWram } from './to-wram.mjs';
import { queueLayerCopy, sendLayerCopies } from '../src/platform/matrix-transfers.mjs';
import { queueText, resetTextWindow } from '../src/matrix/matrix-text.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import * as W from '../src/data/wram.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
import { MATRIX_COPY_BYTE_COUNT } from '../src/platform/matrix-transfers.mjs';
import { matrixObjectListWord } from '../src/state/matrix-world.mjs';
test('matrix fields import and project every independent entry without overlapping prior owners', () => {
  storageContract(MATRIX_FIELDS, detachMatrix, [COMBAT_FIELDS, SCENE_ROOM_FIELDS]);
});

test('matrix speed and position fragments keep their object aliases and odd boundary words', () => {
  const mem = blankMemory();
  detachObjectStorage(mem.wram);
  const state = detachMatrix(mem.wram),
    objects = objectTable(mem.wram);
  mem.write16(WRAM + W.DRAW_LIST_INDEX - 1, 0xabcd);
  assert.equal(objects.flags.at(-1), 0xcd00);
  assert.equal(state.speedXTail[0], 0xab);
  mem.write16(WRAM + W.OBJECT_NUMBER - 1, 0x1234);
  assert.equal(state.speedYHead.at(-1), 0x3400);
  assert.equal(objects.number[0], 0x12);
  mem.write16(WRAM + W.MATRIX_SPEED_Y + W.MATRIX_OBJECT_END - 2, 0x5678);
  assert.equal(
    objects.number[(W.MATRIX_SPEED_Y + W.MATRIX_OBJECT_END - 2 - W.OBJECT_NUMBER) / 2],
    0x5678,
  );
  mem.write16(WRAM + W.MATRIX_ANIMATION - 1, 0x9abc);
  assert.equal(state.personaY.at(-1), 0xbc00);
  assert.equal(state.animation[0], 0x9a);
  assert.equal(mem.wram[W.DRAW_LIST_INDEX], 0);
});

test('ordinary draw-list and NMI/VRAM queues use the same matrix-owned bytes', () => {
  const mem = blankMemory(),
    state = detachMatrix(mem.wram);
  mem.write16(W.DRAW_LIST_INDEX, 6);
  mem.write16(W.NMI_JOB_LISTS, 3);
  mem.write16(W.PICTURE_UPLOAD_BANKS, 0x7e);
  mem.write16(W.PICTURE_UPLOAD_SLOTS, 0x5678);
  assert.equal(state.speedXTail[0], 6);
  assert.equal(frameRequests(mem.wram).jobs[0], 3);
  assert.equal(state.animationClock[(W.PICTURE_UPLOAD_BANKS - W.MATRIX_ANIMATION_CLOCK) / 2], 0x7e);
  assert.equal(state.health[0], 0x5678);
  mem.write16(W.PICTURE_UPLOAD_SOURCES + 0x20, 0x9abc);
  assert.equal(state.nodeColumns[1], 0x9abc);
  assert.equal(mem.wram[W.PICTURE_UPLOAD_SLOTS], 0);
});

test('matrix DMA records retain their object overlay, order and NMI reset', () => {
  const reference = blankMemory(),
    live = blankMemory(),
    sent = [];
  detachObjectStorage(live.wram);
  detachMatrix(live.wram);
  for (const mem of [reference, live]) {
    queueLayerCopy(mem.wram, 0x20, 0x015a, 'text', 0);
    queueLayerCopy(mem.wram, 4, 0x1234, 'far', 0x40);
    mem.write16(MATRIX_COPIES_PENDING, 1);
    const copies = [];
    sendLayerCopies(mem.wram, {
      copyToVram(next) {
        for (let record; (record = next());) copies.push({ ...record });
      },
    });
    sent.push(copies);
  }
  assert.deepEqual(sent[1], sent[0]);
  assert.deepEqual(
    sent[1].map((v) => [v.bytes, v.source, v.address]),
    [
      [0x20, 0x7f015a, 0x800],
      [4, 0x7f1234, 0x2440],
    ],
  );
  assert.deepEqual(toWram(live), toWram(reference));
  assert.equal(frameRequests(live.wram).copyEnd[0], 0);
  assert.equal(frameRequests(live.wram).copiesPending[0], 0);
  assert.equal(live.wram[MATRIX_COPY_BYTE_COUNT], 0);
});

test('Matrix copy records preserve shared object words, layer padding and odd queue indices', () => {
  for (const offset of [0, 1, 80, 88]) {
    const mem = blankMemory();
    const control = frameRequests(mem.wram);
    control.copyEnd[0] = offset;
    mem.write16(MATRIX_COPY_BYTE_COUNT + offset + 2, 0xabcd);
    queueLayerCopy(mem.wram, 0x1234, 0x5678, 'text', 0x9abc);
    const projected = toWram(mem);
    const word = (at) => projected[at] | (projected[at + 1] << 8);
    assert.equal(word(MATRIX_COPY_BYTE_COUNT + offset), 0x1234);
    assert.equal(word(MATRIX_COPY_BYTE_COUNT + offset + 2), 0xab02);
    assert.equal(word(MATRIX_COPY_BYTE_COUNT + offset + 4), 0x5678);
    assert.equal(word(MATRIX_COPY_BYTE_COUNT + offset + 6), 0x9abc);
    assert.equal(word(MATRIX_COPY_BYTE_COUNT + offset + 8), 0);
    mem.write16(MATRIX_COPY_BYTE_COUNT + offset, 0x4321);
    control.copiesPending[0] = 1;
    // The consumer begins at record zero; this case observes the shared object word.
    if (offset === 0) {
      objectTable(mem.wram).frameCount[objectTable(mem.wram).frameCount.length - 1] = 0x2468;
      const sent = [];
      sendLayerCopies(mem.wram, {
        copyToVram(next) {
          for (let record; (record = next());) sent.push({ ...record });
        },
      });
      assert.equal(sent[0].bytes, 0x2468);
    }
  }
});

test('an odd copy layer store does not rewrite the adjacent padding byte', () => {
  const mem = blankMemory(),
    objects = objectTable(mem.wram),
    writes = [];
  // Observe stores to the word containing layer padding and the source low byte.
  // Only the source byte belongs to this queue operation; padding is untouched.
  objects.pictureChange = new Proxy(objects.pictureChange, {
    get: (target, key) => Reflect.get(target, key, target),
    set(target, key, value) {
      if (key === '1') writes.push(value);
      return Reflect.set(target, key, value);
    },
  });
  frameRequests(mem.wram).copyEnd[0] = 1;
  queueLayerCopy(mem.wram, 0x1234, 0x5678, 'text', 0x9abc);
  assert.deepEqual(writes, [0x7800]);
});

test('matrix text ring preserves bank words and wraps through the independent queue', () => {
  const reference = blankMemory(),
    live = blankMemory();
  detachObjectStorage(live.wram);
  const state = detachMatrix(live.wram);
  for (const mem of [reference, live]) {
    const m = { mem, wram: mem.wram };
    resetTextWindow(m);
    for (let n = 0; n < 9; n++) queueText(m, 0x7f4000 + 2 * n, 0x567f);
  }
  assert.deepEqual(toWram(live), toWram(reference));
  assert.equal(state.textQueueEnd[0], 4);
  assert.equal(state.textQueueAddresses[0], 0x4010);
  assert.ok(state.textQueueBanks.every((v) => v === 0x567f));
  assert.equal(objectTable(live.wram).task[0], 2);
  assert.equal(live.wram[W.MATRIX_TEXT_QUEUE], 0);
});

test('decker byte fields retain odd health/skill and download/data word aliases', () => {
  const mem = blankMemory(),
    state = detachMatrix(mem.wram);
  mem.write16(0x800000 + W.DECKER_HEALTH, 0x5678);
  mem.write16(0x800000 + W.DECKER_DOWNLOAD_BITS, 0x1234);
  mem.write16(0x800000 + W.DECKER_RECORD, 0x9abc);
  assert.equal(state.deckerHealth[0], 0x78);
  assert.equal(state.computerSkill[0], 0x56);
  assert.equal(state.deckerDownloads[0], 0x34);
  assert.equal(state.deckerData[0], 0x12);
  assert.equal(state.deckerRecord[0], 0x9abc);
  assert.equal(state.deckerMemory[0], 0);
  assert.equal(mem.wram[W.DECKER_HEALTH], 0);
});

test('fixtures and the live loop keep Matrix storage resident', () => {
  const mem = blankMemory();
  mem.write16(W.MATRIX_HEALTH, 12);
  assert.equal(matrixState(mem.wram).health[0], 12);
  assert.equal(mem.wram[W.MATRIX_HEALTH], 0);
  const game = new LiveGame({ rom: cartridgeImage() });
  matrixState(game.memory.wram).health[0] = 30;
  assert.equal(game.memory.read16(W.MATRIX_HEALTH), 30);
  assert.equal(game.memory.wram[W.MATRIX_HEALTH], 0);
});

test('picture upload fragments import and project without overlapping Matrix state', () => {
  storageContract(TRANSFER_BUFFER_FIELDS, detachTransferBuffers, [
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
  ]);
});

test('frame transfer requests import and project without overlapping game or upload storage', () => {
  storageContract(FRAME_REQUEST_FIELDS, detachFrameRequests, [
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    WINDOW_TEXT_FIELDS,
    TRANSFER_BUFFER_FIELDS,
  ]);
});

test('picture source records share Matrix queue control mailboxes in both directions', () => {
  const mem = blankMemory(),
    state = frameRequests(mem.wram);
  const offset = MATRIX_COPIES_PENDING - W.PICTURE_UPLOAD_SOURCES;
  setUploadRecordWord(mem.wram, 'sources', offset, 0x1234);
  assert.equal(state.copiesPending[0], 0x1234);
  state.copiesPending[0] = 0xabcd;
  assert.equal(uploadRecordWord(mem.wram, 'sources', offset), 0xabcd);
});

test('open frame jobs remain a live word of the Matrix persona coordinate list', () => {
  const mem = blankMemory(),
    state = frameRequests(mem.wram),
    offset = W.NMI_JOB_LISTS - W.MATRIX_PERSONA_X;
  matrixObjectListWord(mem.wram, 'x', offset).set(0x1234);
  assert.equal(state.jobs[0], 0x1234);
  state.jobs[0] = 0xabcd;
  assert.equal(matrixObjectListWord(mem.wram, 'x', offset).get(), 0xabcd);
  matrixObjectListWord(mem.wram, 'x', offset + 1).set(0x5678);
  assert.equal(state.jobs[0], 0x78cd);
  assert.equal(matrixState(mem.wram).personaXTail[0] & 0xff, 0x56);
  assert.equal(toWram(mem)[W.NMI_JOB_LISTS], 0xcd);
});

test('Matrix record projection shares animation arrays through either initialization order', () => {
  for (const platformFirst of [false, true]) {
    const mem = blankMemory();
    mem.wram[W.OBJECT_FRAME_COUNT] = 0x34;
    const first = platformFirst ? sharedObjectRecords(mem.wram) : objectTable(mem.wram);
    const objects = objectTable(mem.wram),
      records = sharedObjectRecords(mem.wram);
    assert.equal(first.frameCount, objects.frameCount);
    assert.equal(records.frameCount, objects.frameCount);
    assert.equal(records.pictureChange, objects.pictureChange);
    assert.equal(objects.frameCount[0], 0x34);
    mem.wram[W.OBJECT_FRAME_COUNT] = 0xff;
    records.frameCount[0] = 0x1234;
    assert.equal(mem.read16(W.OBJECT_FRAME_COUNT), 0x1234);
    assert.equal(toWram(mem)[W.OBJECT_FRAME_COUNT + 1], 0x12);
    assert.equal(mem.wram[W.OBJECT_FRAME_COUNT], 0xff);
  }
});
