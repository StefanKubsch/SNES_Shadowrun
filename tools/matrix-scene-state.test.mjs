import { matrixPresentationState } from '../src/platform/matrix-presentation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import { updateMatrixFrame } from '../src/matrix/matrix-scene.mjs';
test(`matrix frame retains late cursor reads and byte aliases`, () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
    { mem } = side.a;
  detachObjectStorage(mem.wram);
  detachMatrix(mem.wram);
  detachSceneRoom(mem.wram);
  const state = matrixSceneState(mem),
    presentation = matrixPresentationState(mem.wram);
  state.extraNodes = 0xabcd;
  state.system = 0x12;
  assert.equal(state.extraNodes, 0x12cd);
  state.deckerDataBits = 0x34;
  state.deckerDownloadBits = 0x56;
  assert.equal(state.deckerDataBits, 0x34);
  state.scrollX = 0x123;
  state.scrollY = 0x345;
  state.randomState = 1;
  presentation.textCursorShown = 0;
  state.textCursor = 2;
  const calls = [];
  side.a.video.setVramWord = (address, value) => {
    calls.push([address, value]);
    if (address === 0x800 && value === 0) state.textCursor = 0x66;
  };
  updateMatrixFrame({ a: side.a });
  assert.equal(state.farScrollX, 0x91);
  assert.equal(state.farScrollY, 0x1a2);
  assert.equal(presentation.textCursorShown, 0x66);
  assert.deepEqual(calls.at(-1), [0x866, 0x2c02]);
  assert.equal(state.deckerDataBits, 0x34);
  assert.equal(state.deckerDownloadBits, 0x56);
});
