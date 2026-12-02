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
  colourCycleA: W.MATRIX_COLOUR_CYCLE_A,
  colourCycleB: W.MATRIX_COLOUR_CYCLE_B,
  deathCounter: W.MATRIX_DEATH_COUNTER,
  dmaRecords: W.MATRIX_DMA_RECORDS,
  health: W.MATRIX_HEALTH,
  memory: W.MATRIX_MEMORY,
  memoryShown: W.MATRIX_MEMORY_SHOWN,
  textBusy: W.MATRIX_TEXT_BUSY,
  textColumns: W.MATRIX_TEXT_COLUMNS,
  textCount: W.MATRIX_TEXT_COUNT,
  textCursor: W.MATRIX_TEXT_CURSOR,
  textCursorShown: W.MATRIX_TEXT_CURSOR_SHOWN,
  textDelay: W.MATRIX_TEXT_DELAY,
  textFill: W.MATRIX_TEXT_FILL,
  textLine: W.MATRIX_TEXT_LINE,
  textLines: W.MATRIX_TEXT_LINES,
  textPalette: W.MATRIX_TEXT_PALETTE,
  textQueueEnd: W.MATRIX_TEXT_QUEUE_END,
  textQueueStart: W.MATRIX_TEXT_QUEUE_START,
  textScroll: W.MATRIX_TEXT_SCROLL,
  pointer: 0x34,
  pointerBank: 0x36,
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
      const values = matrixState(raw.wram)?.[name],
        index = indexOf(offset);
      return values && index !== -1 ? values[index] : raw.read16Bank0(base + offset);
    },
    write(offset, value) {
      const values = matrixState(raw.wram)?.[name],
        index = indexOf(offset);
      if (values && index !== -1) values[index] = value;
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
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      messages: workspaceByte(mem.wram, W.MATRIX_MESSAGES),
      pointerBankByte: workspaceByte(mem.wram, FIELDS.pointerBank),
      countDigit: { get: () => mem.read8(W.MATRIX_IC_TEXT_COUNT) },
      address: { get: () => (state.pointerBankByte << WORD_BITS) | state.pointer },
    },
  );
  states.set(mem, state);
  return state;
}
