import test from 'node:test';
import assert from 'node:assert/strict';
import { queueVramCopy, sendVramCopies } from '../src/platform/matrix-transfers.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`Matrix transfers retain lazy reads and acknowledge only successful output (${detached})`, () => {
    const mem = blankMemory(),
      state = matrixSceneState(mem);
    // Install the control view first, then detach its storage.
    sendVramCopies(mem.wram, {});
    if (detached) {
      detachObjectStorage(mem.wram);
      detachMatrix(mem.wram);
    }
    queueVramCopy(mem.wram, 4, 0x7f1234, 0x800);
    queueVramCopy(mem.wram, 6, 0x7e5678, 0x1000);
    state.dmaRecords = 1;
    assert.throws(
      () =>
        sendVramCopies(mem.wram, {
          copyToVram(next) {
            const first = next();
            assert.deepEqual(first, {
              bytes: 4,
              increment: 0x80,
              source: 0x7f1234,
              address: 0x800,
            });
            mem.write16(W.WRAM + W.DMA_RECORD_SOURCE + W.DMA_RECORD_BYTES, 0x9abc);
            const second = next();
            assert.equal(second, first);
            assert.equal(second.source, 0x7e9abc);
            assert.equal(next(), null);
            state.dmaRecords = 2;
            throw new Error('transfer failed');
          },
        }),
      /transfer failed/,
    );
    assert.equal(state.dmaEnd, 16);
    assert.equal(state.dmaRecords, 2);
    const copies = [];
    sendVramCopies(mem.wram, {
      copyToVram(next) {
        for (let record; (record = next());) copies.push({ ...record });
        state.dmaEnd = 0x1234;
        state.dmaRecords = 3;
      },
    });
    assert.equal(copies.length, 2);
    assert.equal(copies[1].source, 0x7e9abc);
    assert.equal(state.dmaEnd, 0);
    assert.equal(state.dmaRecords, 0);
    if (detached) assert.equal(mem.wram[W.DMA_RECORD_COUNT], 0);
  });

  test(`Matrix transfer end alias keeps the captured cursor and publication order (${detached})`, () => {
    const mem = blankMemory(),
      state = matrixSceneState(mem);
    if (detached) detachMatrix(mem.wram);
    const offset = W.MATRIX_DMA_END - W.DMA_RECORD_COUNT;
    state.dmaEnd = offset;
    queueVramCopy(mem.wram, 4, 0x7f1234, 0x5678);
    assert.equal(state.dmaEnd, offset + W.DMA_RECORD_BYTES);
    assert.equal(state.dmaRecords, 0x7f80);
    assert.equal(state.memoryLimit, 0x1234);
    assert.equal(state.memoryShown, 0x5678);
    assert.equal(state.memory, 0);
  });
}
