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
  deathCounter: W.MATRIX_DEATH_COUNTER,
  dmaRecords: W.MATRIX_DMA_RECORDS,
  health: W.MATRIX_HEALTH,
  memory: W.MATRIX_MEMORY,
  memoryShown: W.MATRIX_MEMORY_SHOWN,
  textBusy: W.MATRIX_TEXT_BUSY,
  textQueueEnd: W.MATRIX_TEXT_QUEUE_END,
  textQueueStart: W.MATRIX_TEXT_QUEUE_START,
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
