// Original header and menu text extraction from the address image. Validated
// product placement remains in src/data/.
import { BYTE_BITS, HEX_RADIX } from '../src/constants/bits.mjs';
import { CODE_BANK_BASE } from '../src/constants/memory-map.mjs';
import { FIELDS, TITLE, TITLE_LENGTH, VECTORS, VECTOR_TABLE } from './image-header.mjs';
import { MENU_TEXT_RUNS, label, printable } from '../src/data/menu-texts.mjs';
import { VmFault } from '../src/vm/memory.mjs';

const hex = (v, width) =>
  v
    .toString(HEX_RADIX)
    .toUpperCase()
    .padStart(2 * width, '0');
export function readHeader(read8) {
  const at = (a) => read8(CODE_BANK_BASE | a),
    word = (a) => at(a) | (at(a + 1) << BYTE_BITS);
  const title = String.fromCharCode(
    ...Array.from({ length: TITLE_LENGTH }, (_, k) => at(TITLE + k)),
  ).replace(/ +$/, '');
  const fields = Object.fromEntries(
    FIELDS.map(([name, a, width]) => [name, hex(width === 1 ? at(a) : word(a), width)]),
  );
  return {
    title,
    ...fields,
    vectors: Object.fromEntries(
      VECTORS.map((name, k) => [name, hex(word(VECTOR_TABLE + 2 * k), 2)]),
    ),
  };
}

export function readMenuTexts(read8) {
  const texts = [];
  for (const [start, end] of MENU_TEXT_RUNS) {
    for (let p = start; p < end;) {
      let q = p;
      while (q < end && read8(q)) q++;
      const text = String.fromCharCode(...Array.from({ length: q - p }, (_, i) => read8(p + i)));
      if (q >= end || !printable(text)) throw new VmFault('menu_text_layout_required', p);
      texts.push({ address: label(p), text });
      p = q + 1;
    }
  }
  return texts;
}
