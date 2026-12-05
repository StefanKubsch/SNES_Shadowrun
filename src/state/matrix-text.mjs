import { STATE_LAYOUT } from './state-layout.mjs';
import { ownedField } from './named-fields.mjs';
import { matrixWorkWord, readStateByte, writeStateByte } from './objects.mjs';
// Matrix text ring, typing cursor, gauges and shared colour-cycle state.
// Existing object/Matrix owners remain authoritative; encoded content stays separate.
import * as W from '../data/wram.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { MATRIX_COUNT_TEXT, matrixCountTextWord } from './scene-room.mjs';

import { BYTE_BITS, BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';
export const MATRIX_TEXT_CONTENT = Object.freeze({
  countText: W.MATRIX_IC_TEXT_BUFFER,
  countTextEnd: W.MATRIX_IC_TEXT_END,
});
const MATRIX_WORDS = {
  colourCycleA: 'colourCycleA',
  colourCycleB: 'colourCycleB',
  textColumns: 'textColumns',
  textCount: 'textCount',
  textCursor: 'textCursor',
  textCursorShown: 'textCursorShown',
  textDelay: 'textDelay',
  textFill: 'textFill',
  textLine: 'textLine',
  textLines: 'textLines',
  textPalette: 'textPalette',
  textScroll: 'textScroll',
};
// Owner fields by name: [owner, field, index].
// The text pointer (direct page 34 to 36) is the Matrix owner's: the scratch probe
// finds frame state there only while a Matrix text is typed.
const OWNED_FIELDS = {
  pointer: [matrixState, 'textPointer'],
  pointerBank: [matrixState, 'textPointerBank'],
  deathCounter: [matrixState, 'deathCounter'],
  dmaRecords: [matrixState, 'dmaRecords'],
  health: [matrixState, 'health'],
  memory: [matrixState, 'memory'],
  memoryShown: [matrixState, 'memoryShown'],
  textBusy: [matrixState, 'textBusy'],
  textQueueEnd: [matrixState, 'textQueueEnd'],
  textQueueStart: [matrixState, 'textQueueStart'],
};
const states = new WeakMap();
// Normal ring entries access their arrays directly. Damaged or odd cursors retain
// the byte boundary, including overlaps with adjacent fields and whole bank words
// (an original-index contract: the word at the work RAM offset base + offset).
function queueField(wram, name) {
  const { count, stride } = MATRIX_FIELDS[name],
    base = STATE_LAYOUT.matrix[name];
  const indexOf = (offset) => {
    const index = offset / stride;
    return Number.isInteger(index) && index >= 0 && index < count ? index : -1;
  };
  return {
    read(offset) {
      const index = indexOf(offset);
      if (index !== -1) return matrixState(wram)[name][index];
      const at = base + offset;
      return readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
    },
    write(offset, value) {
      const index = indexOf(offset);
      if (index !== -1) matrixState(wram)[name][index] = value;
      else {
        writeStateByte(wram, base + offset, value & BYTE_MASK);
        writeStateByte(wram, base + offset + 1, (value >>> BYTE_BITS) & BYTE_MASK);
      }
    },
  };
}
export function matrixTextWindowState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const addresses = queueField(mem.wram, 'textQueueAddresses'),
    banks = queueField(mem.wram, 'textQueueBanks');
  state = Object.defineProperties(
    {
      readQueueAddress: addresses.read,
      readQueueBank: banks.read,
      writeQueueAddress: addresses.write,
      writeQueueBank: banks.write,
    },
    {
      ...Object.fromEntries(
        Object.entries(OWNED_FIELDS).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(mem.wram, owner, field, index),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(MATRIX_WORDS).map(([n, name]) => [n, matrixWorkWord(mem.wram, name)]),
      ),
      messages: ownedField(mem.wram, matrixState, 'messages'),
      countDigit: {
        get: () => matrixCountTextWord(mem.wram, MATRIX_COUNT_TEXT.countByte) & BYTE_MASK,
      },
      address: { get: () => (state.pointerBank << WORD_BITS) | state.pointer },
    },
  );
  states.set(mem, state);
  return state;
}
