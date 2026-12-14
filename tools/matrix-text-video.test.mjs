import { matrixPresentationState } from '../src/platform/matrix-presentation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory } from './state-storage-contract.mjs';
import { sceneRoomState } from '../src/state/scene-room.mjs';
import { matrixTextWindowState } from '../src/state/matrix-text.mjs';
import { updateGauges } from '../src/matrix/matrix-text.mjs';
import { MATRIX_PRESENTATION_BUFFERS as B } from '../src/platform/matrix-buffers.mjs';
import {
  selectMatrixTextPalette,
  writeMatrixTextCharacter,
} from '../src/platform/matrix-text-video.mjs';
import { matrixBankWord, setMatrixBankWord } from '../src/state/matrix-bank.mjs';
import { frameRequests } from '../src/platform/frame-requests.mjs';
import { sendLayerCopies } from '../src/platform/matrix-transfers.mjs';

function gaugeMemory() {
  const mem = blankMemory();
  setMatrixBankWord(mem, B.gaugeFull, 0x11);
  for (let i = 0; i < 7; i++) setMatrixBankWord(mem, B.gaugePartial + i * 2, 0x20 + i);
  setMatrixBankWord(mem, B.gaugeEmpty, 0x33);
  setMatrixBankWord(mem, B.gaugeCap, 0x44);
  return mem;
}

test('Matrix glyphs retain the text-row alias in the shared room geometry', () => {
  const mem = blankMemory(),
    room = sceneRoomState(mem.wram);
  setMatrixBankWord(mem, B.textRow, 0x123);
  selectMatrixTextPalette(mem, 2);
  writeMatrixTextCharacter(mem, 0xcd, 2);
  assert.equal(matrixPresentationState(mem.wram).textPalette, 0x800);
  assert.equal(matrixBankWord(mem, B.textRow + 2), 0x2923);
  assert.equal(room.wallMap[(B.textRow + 2) / 2], 0x2923);
  assert.equal(mem.wram[0x10000 + B.textRow + 2], 0);
});

test('Matrix gauge projection preserves partial and full rows, queued order and shown progression', () => {
  const mem = gaugeMemory(),
    state = matrixTextWindowState(mem);
  state.deathCounter = state.health = 18;
  state.memoryShown = 63;
  state.memory = 64;
  updateGauges({ mem, wram: mem.wram });
  assert.equal(state.memoryShown, 64);
  assert.equal(matrixBankWord(mem, B.gaugeWidth), 64);
  assert.deepEqual(
    Array.from({ length: 5 }, (_, i) => matrixBankWord(mem, B.healthGauge + i * 2)),
    [0x44, 0x11, 0x26, 0x33, 0x33],
  );
  assert.equal(matrixBankWord(mem, B.healthGauge + 26), 0x4044);
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => matrixBankWord(mem, B.memoryGauge + i * 2)),
    [0x44, ...Array(8).fill(0x11), 0x4044],
  );
  assert.equal(frameRequests(mem.wram).copiesPending[0], 2);
  const sent = [];
  sendLayerCopies(mem.wram, {
    copyToVram(next) {
      for (let item; (item = next());) sent.push([item.bytes, item.source, item.address]);
    },
  });
  assert.deepEqual(sent, [
    [28, 0x7f01de, 0xec1],
    [20, 0x7f01fa, 0xf01],
  ]);
});

test('a failed second gauge write retains the first published copy and both shown changes', () => {
  const mem = gaugeMemory(),
    state = matrixTextWindowState(mem),
    write = mem.write8.bind(mem);
  state.health = 20;
  state.memory = 40;
  mem.write8 = (at, value) => {
    if (at === 0x7f01fa) throw new Error('row unavailable');
    return write(at, value);
  };
  assert.throws(() => updateGauges({ mem, wram: mem.wram }), /row unavailable/);
  assert.equal(state.deathCounter, 1);
  assert.equal(state.memoryShown, 1);
  assert.equal(state.copiesPending, 1);
  assert.equal(frameRequests(mem.wram).copyEnd[0], 8);
  assert.equal(matrixBankWord(mem, B.gaugeWidth), 64);
});
