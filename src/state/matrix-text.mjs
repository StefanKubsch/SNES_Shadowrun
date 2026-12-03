import { ownedField } from './named-fields.mjs';
import { matrixWorkWord } from './objects.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
// Matrix text ring, typing cursor, gauges and shared colour-cycle state.
// Existing object/Matrix owners remain authoritative; encoded content stays separate.
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';

import { WORD_BITS } from '../constants/bits.mjs';
export const MATRIX_TEXT_CONTENT = Object.freeze({
  countText: W.MATRIX_IC_TEXT_BUFFER,
  countTextEnd: W.MATRIX_IC_TEXT_END,
});
const FIELDS = {
  pointer: 0x34,
  pointerBank: 0x36,
};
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
// Owner fields of FIELDS by name: [owner, field, index].
const OWNED_FIELDS = {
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
// the byte boundary, including overlaps with adjacent fields and whole bank words.
function queueField(raw, name) {
  const { base, count, stride } = MATRIX_FIELDS[name];
  const indexOf = (offset) => {
    const index = offset / stride;
    return Number.isInteger(index) && index >= 0 && index < count ? index : -1;
  };
  return {
    read(offset) {
      const index = indexOf(offset);
      return index !== -1 ? matrixState(raw.wram)[name][index] : raw.read16Bank0(base + offset);
    },
    write(offset, value) {
      const index = indexOf(offset);
      if (index !== -1) matrixState(raw.wram)[name][index] = value;
      else raw.write16Bank0(base + offset, value);
    },
  };
}
export function matrixTextWindowState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    addresses = queueField(raw, 'textQueueAddresses'),
    banks = queueField(raw, 'textQueueBanks');
  state = Object.defineProperties(
    {
      readQueueAddress: addresses.read,
      readQueueBank: banks.read,
      writeQueueAddress: addresses.write,
      writeQueueBank: banks.write,
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(mem.wram, at)]),
      ),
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
      pointerBankByte: workspaceByte(mem.wram, FIELDS.pointerBank),
      countDigit: { get: () => mem.read8(W.MATRIX_IC_TEXT_COUNT) },
      address: { get: () => (state.pointerBankByte << WORD_BITS) | state.pointer },
    },
  );
  states.set(mem, state);
  return state;
}
