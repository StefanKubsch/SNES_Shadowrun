// Text cursor and decimal digits over named window/buffer fields.
import { windowState, windowManagerState } from '../state/windows.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { wordQuotient, wordRemainder } from '../system/word-division.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const BORDER_COLUMNS = 2,
  DIGITS = 5,
  RADIX = 10,
  CHARACTER_ZERO = 0x30,
  ORIGINAL_CARRY = 0xe000;
export function setTextCursor(h) {
  const { mem } = sceneRuntime(h),
    state = windowManagerState(mem.wram),
    record = windowState(mem.wram, state.windowArgument);
  // The original's sum carried from E000 on: it held the tile with the priority bit 2000.
  const start = record.firstTile + state.valueArgument,
    left = start & WORD_MASK,
    product =
      (state.cursorRowArgument & BYTE_MASK) *
      (((record.columns & BYTE_MASK) - BORDER_COLUMNS) & BYTE_MASK);
  record.cursorTile = left + product + (start >= ORIGINAL_CARRY ? 1 : 0);
  record.cursorPixel = 0;
}
export function* printNumber(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = sceneRuntime(h),
    state = windowManagerState(mem.wram);
  yield () => {
    state.writeTextWord(DIGITS, 0);
    let index = DIGITS,
      value = state.valueArgument;
    do {
      index = (index - 1) & WORD_MASK;
      state.writeTextByte(index, CHARACTER_ZERO + (wordRemainder(value, RADIX) & BYTE_MASK));
      value = wordQuotient(value, RADIX);
    } while (value !== 0);
    if (index !== 0) {
      let target = 0;
      for (;;) {
        const value = state.readTextByte(index);
        state.writeTextByte(target, value);
        if (value === 0) break;
        index = (index + 1) & WORD_MASK;
        target = (target + 1) & WORD_MASK;
      }
    }
  };
  yield* renderBuffer(h, events);
}
export function setTextCursorAt(h, window, column = 0, row = 0) {
  const state = windowManagerState(h.a.mem.wram);
  state.windowArgument = window;
  state.valueArgument = column;
  state.cursorRowArgument = row;
  setTextCursor(h);
}
export function setWindowTextArea(h, window, leftPixel, width) {
  const record = windowState(h.a.mem.wram, window);
  record.leftPixel = leftPixel;
  if (width === 0 || width & WORD_SIGN)
    width = (width + record.columns - BORDER_COLUMNS) & WORD_MASK;
  record.widthPixels = width;
}
