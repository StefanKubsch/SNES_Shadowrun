// Original Matrix text and list extraction from the address image. Validated product
// placement and the text encoding remain in src/data/matrix-texts.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { hex, label, wordReader } from '../src/data/rom-bytes.mjs';
import { MATRIX_LISTS, MATRIX_TEXTS, MATRIX_END } from '../src/data/matrix-texts.mjs';
import { BANK_MASK, BYTE_HEX_DIGITS, LONG_BYTES, WORD_BITS } from '../src/constants/bits.mjs';

const LIST_COUNT = 6,
  LIST_ENTRY = 1,
  LIST_ENTRY_BYTES = LONG_BYTES;
// The text byte codes of src/data/matrix-texts.mjs.
const TEXT_END = 0,
  PALETTE_FIRST = 1,
  PALETTE_LAST = 3,
  NEW_LINE = 4,
  WAIT = 5,
  BACK = 6,
  FIRST_CHARACTER = 0x20,
  LAST_CHARACTER = 0x7e,
  TOKEN_START = 0x7b;

function decodeMatrixText(read8, at) {
  let text = '';
  for (;;) {
    const b = read8(at++);
    if (b === TEXT_END) return { text, length: at };
    if (b === NEW_LINE) text += '\n';
    else if (b >= PALETTE_FIRST && b <= PALETTE_LAST) text += `{palette ${b - PALETTE_FIRST}}`;
    else if (b === WAIT) text += `{wait ${read8(at++)}}`;
    else if (b === BACK) text += '{back}';
    else if (b < FIRST_CHARACTER || b > LAST_CHARACTER || b === TOKEN_START)
      text += `{x${hex(b, BYTE_HEX_DIGITS)}}`;
    else text += String.fromCharCode(b);
  }
}

export function readMatrixTexts(read8) {
  const word = wordReader(read8);
  const texts = [];
  let at = MATRIX_TEXTS;
  while (at < MATRIX_END) {
    const { text, length } = decodeMatrixText(read8, at);
    texts.push({ address: label(at), text });
    at = length;
  }
  if (at !== MATRIX_END) throw new VmFault('matrix_layout_changed', MATRIX_END);
  at = MATRIX_LISTS + 2 * LIST_COUNT;
  const lists = Array.from({ length: LIST_COUNT }, (_, n) => {
    if (((MATRIX_LISTS & BANK_MASK) | word(MATRIX_LISTS + 2 * n)) !== at)
      throw new VmFault('matrix_layout_changed', MATRIX_LISTS + 2 * n);
    const entries = Array.from({ length: read8(at) }, (_, k) => {
      const entry = at + LIST_ENTRY + LIST_ENTRY_BYTES * k;
      return label((read8(entry + 2) << WORD_BITS) | word(entry));
    });
    at += LIST_ENTRY + LIST_ENTRY_BYTES * entries.length;
    return entries;
  });
  if (at !== MATRIX_TEXTS) throw new VmFault('matrix_layout_changed', at);
  return { lists, texts };
}
