// Format a shared 32-bit value as decimal text, grouping thousands with commas.
// Repeated subtraction keeps live input reads and the original remainder fields.
import { decimalTextState } from '../state/decimal-text.mjs';
import { drawTextBuffer, renderTextBuffer } from './text-draw.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';

// The powers' table, its stride and end; the power offsets followed by a comma; the
// characters of the digit 0, the comma and the line end.
const POWERS_LOW = 0xfe45,
  POWERS_HIGH = 0xfe47,
  POWER_BYTES = 4,
  POWERS_END = 0x21,
  COMMA_OFFSETS = Object.freeze([4, 0x10, 0x1c]),
  CHARACTER_ZERO = 0x30,
  CHARACTER_COMMA = 0x2c,
  LINE_END = 0x0d;
// The digits into the text buffer; returns the offset after them.
function writeDigits(mem) {
  const state = decimalTextState(mem.wram);
  state.digitOffset = 0;
  let offset = 0;
  for (let power = 0; power < POWERS_END;) {
    let quotient = 0;
    for (;;) {
      const low = state.low - dataBankWord(mem, POWERS_LOW, power),
        high = state.high - dataBankWord(mem, POWERS_HIGH, power) - (low < 0 ? 1 : 0);
      state.remainderLow = low;
      if (high < 0) break;
      state.high = high;
      state.low = low;
      quotient++;
    }
    power += POWER_BYTES;
    if (!offset && !quotient) continue;
    state.text.writeTextByte(offset, (quotient + CHARACTER_ZERO) & BYTE_MASK);
    offset++;
    if (COMMA_OFFSETS.includes(power)) state.text.writeTextByte(offset++, CHARACTER_COMMA);
    state.digitOffset = offset;
  }
  return offset;
}

// Convert before yielding to the text renderer.
export function* decimalNumber(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = decimalTextState(mem.wram);
  yield () => {
    const offset = writeDigits(mem);
    state.text.writeTextByte(offset, (state.lastDigit + CHARACTER_ZERO) & BYTE_MASK);
    state.text.writeTextByte(offset + 1, LINE_END);
    state.text.writeTextByte(offset + 2, 0);
  };
  yield* renderTextBuffer(h, events, renderBuffer);
}
