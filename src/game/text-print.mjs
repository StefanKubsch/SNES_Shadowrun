// Decode a text into the shared named buffer and render it at the window cursor.
// The characters come as decoded pairs from the loaded texts (src/content/texts.mjs).
import { textDecodingState } from '../state/text-decoding.mjs';
import { windowManagerState } from '../state/windows.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { languageText } from '../data/language.mjs';
import { eachTextPair } from '../content/texts.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

const TEXT_END = 0x0a;

// Decode the text into the text buffer; returns its length.
function decodeText(mem, id) {
  const state = textDecodingState(mem.wram);
  let y = 0;
  const put = (code) => {
    state.buffer.writeTextByte(y, code);
    y = (y + 1) & WORD_MASK;
  };
  eachTextPair(mem, id, (pair) => {
    const first = pair >>> BYTE_BITS,
      second = pair & BYTE_MASK;
    if (first === TEXT_END) return true;
    put(first);
    if (second === 0) return false;
    if (second === TEXT_END) return true;
    put(second);
    return false;
  });
  return y;
}

// Decode and translate before the renderer starts; caller arguments retain their bridge.
export function* printText(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    { wram } = mem;
  yield () => {
    const state = textDecodingState(wram),
      id = state.textArgument;
    let y = decodeText(mem, id);
    const translated = languageText(mem, id);
    if (translated) {
      translated.forEach((code, i) => state.buffer.writeTextByte(i, code));
      y = translated.length;
    }
    state.buffer.writeTextByte(y, 0);
  };
  yield* renderBuffer(h, events);
}

// Print a text into a window at its cursor.
export function* printTextIn(h, events, renderBuffer, window, text) {
  yield () => {
    const state = windowManagerState(h.a.mem.wram);
    state.windowArgument = window;
    state.valueArgument = text;
  };
  yield* printText(h, events, renderBuffer);
}
