import { MATRIX_PRESENTATION_BUFFERS } from '../src/platform/matrix-buffers.mjs';
// The Matrix bank's named buffers keep the original long addresses (step 275).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import {
  MATRIX_BUFFERS,
  matrixBankAddress,
  matrixBankWord,
  setMatrixBankByte,
  setMatrixBankWord,
} from '../src/state/matrix-bank.mjs';
import * as W from '../src/data/wram.mjs';

test('Matrix buffers lie at their original long addresses', () => {
  const at = (name) => matrixBankAddress(MATRIX_BUFFERS[name] ?? MATRIX_PRESENTATION_BUFFERS[name]);
  assert.equal(at('countText'), W.MATRIX_IC_TEXT_BUFFER);
  assert.equal(at('scrollTable'), 0x7f0150);
  assert.equal(at('textRow'), 0x7f015a);
  assert.equal(at('mapEdits'), 0x7f019a);
  assert.equal(at('gaugeWidth'), 0x7f01dc);
  // Character 20 is the first entry of the table the original indexes from 7E:FFC0.
  assert.equal(at('characterTiles'), 0x7effc0 + 0x20 * 2);
});

test('Matrix bank words reach the bus and continue past the bank end', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachSceneRoom(mem.wram);
  setMatrixBankWord(mem, MATRIX_PRESENTATION_BUFFERS.textRow, 0x1234);
  assert.equal(mem.read16(0x7f015a), 0x1234);
  setMatrixBankByte(mem, MATRIX_PRESENTATION_BUFFERS.scrollTable + 4, 0x1ff);
  assert.equal(mem.read8(0x7f0154), 0xff);
  assert.equal(matrixBankWord(mem, 0xffff), mem.read8(0x7fffff) | (mem.read8(0x800000) << 8));
});
