import { MATRIX_PRESENTATION_BUFFERS } from '../src/platform/matrix-buffers.mjs';
import { MATRIX_COPY_END } from '../src/platform/frame-requests.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  queueLayerCopy,
  queueMapEdit,
  sendLayerCopies,
} from '../src/platform/matrix-transfers.mjs';
import { matrixLayerWord, matrixTileEntry } from '../src/platform/matrix-video.mjs';
import { matrixBankWord } from '../src/state/matrix-bank.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import * as W from '../src/data/wram.mjs';
import {
  MATRIX_COPY_BYTE_COUNT,
  MATRIX_COPY_SOURCE,
  MATRIX_COPY_RECORD_BYTES,
} from '../src/platform/matrix-transfers.mjs';

test(`Matrix transfers retain lazy reads and acknowledge only successful output`, () => {
  const mem = blankMemory(),
    state = matrixSceneState(mem);
  // Install the control view first, then detach its storage.
  sendLayerCopies(mem.wram, {});
  detachObjectStorage(mem.wram);
  detachMatrix(mem.wram);
  queueLayerCopy(mem.wram, 4, 0x1234, 'text', 2);
  queueLayerCopy(mem.wram, 6, 0x5678, 'near', 0x41);
  state.copiesPending = 1;
  assert.throws(
    () =>
      sendLayerCopies(mem.wram, {
        copyToVram(next) {
          const first = next();
          assert.deepEqual(first, {
            bytes: 4,
            increment: 0x80,
            source: 0x7f1234,
            address: 0x802,
          });
          mem.write16(W.WRAM + MATRIX_COPY_SOURCE + MATRIX_COPY_RECORD_BYTES, 0x9abc);
          const second = next();
          assert.equal(second, first);
          assert.equal(second.source, 0x7f9abc);
          assert.equal(second.address, 0x2041);
          assert.equal(next(), null);
          state.copiesPending = 2;
          throw new Error('transfer failed');
        },
      }),
    /transfer failed/,
  );
  assert.equal(state.copyEnd, 16);
  assert.equal(state.copiesPending, 2);
  const copies = [];
  sendLayerCopies(mem.wram, {
    copyToVram(next) {
      for (let record; (record = next());) copies.push({ ...record });
      state.copyEnd = 0x1234;
      state.copiesPending = 3;
    },
  });
  assert.equal(copies.length, 2);
  assert.equal(copies[1].source, 0x7f9abc);
  assert.equal(state.copyEnd, 0);
  assert.equal(state.copiesPending, 0);
  assert.equal(mem.wram[MATRIX_COPY_BYTE_COUNT], 0);
});

test(`Matrix map edits carry the BG map word of their tile to the near layer`, () => {
  const mem = blankMemory(),
    state = matrixSceneState(mem);
  // Tile 0x4b (sheet row 9, column 3) with H flip and palette 2.
  queueMapEdit(mem, mem.wram, 6, 0x3ff, 0x4800 | 0x4b);
  assert.equal(matrixBankWord(mem, MATRIX_PRESENTATION_BUFFERS.mapEdits + 6), 0x4800 | 0x126);
  assert.equal(matrixTileEntry(0x4b), 0x126);
  state.copiesPending = 1;
  const copies = [];
  sendLayerCopies(mem.wram, {
    copyToVram(next) {
      for (let record; (record = next());) copies.push({ ...record });
    },
  });
  assert.deepEqual(copies, [
    {
      bytes: 2,
      increment: 0x80,
      source: 0x7f0000 + MATRIX_PRESENTATION_BUFFERS.mapEdits + 6,
      address: 0x23ff,
    },
  ]);
  // A step before the map's first word runs on below it, as the original's sum did.
  assert.equal(matrixLayerWord('near', 0xffff), 0x1fff);
  assert.equal(matrixLayerWord('text', 0xffff), 0x7ff);
});

test(`Matrix transfer end alias keeps the captured cursor and publication order`, () => {
  const mem = blankMemory(),
    state = matrixSceneState(mem);
  detachMatrix(mem.wram);
  const offset = MATRIX_COPY_END - MATRIX_COPY_BYTE_COUNT;
  state.copyEnd = offset;
  queueLayerCopy(mem.wram, 4, 0x1234, 'text', 0x5678);
  assert.equal(state.copyEnd, offset + MATRIX_COPY_RECORD_BYTES);
  assert.equal(state.copiesPending, 2);
  assert.equal(state.memoryLimit, 0x1234);
  assert.equal(state.memoryShown, 0x5678);
  assert.equal(state.memory, 0);
});

test('Matrix node palette is encoded only for display, keeping every tile and attribute', () => {
  const mem = blankMemory();
  for (const palette of [0, 4, 7])
    for (const flags of [0, 0x2000, 0x4000, 0x8000, 0xe000])
      for (const tile of [0, 0x40, 0x41, 0x42, 0x3ff]) {
        matrixSceneState(mem).copyEnd = 0;
        queueMapEdit(mem, mem.wram, 0, 0, tile | flags, palette);
        assert.equal(
          matrixBankWord(mem, MATRIX_PRESENTATION_BUFFERS.mapEdits),
          matrixTileEntry(tile | flags | (palette << 10)),
        );
      }
});
