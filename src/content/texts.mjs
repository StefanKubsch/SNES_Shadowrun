// Texts by number (docs/READABLE-GAME.md): scripts and natives name many texts by a
// number; this gives the text id the printer takes. Built once per game memory with the
// loaded table records, with a byte boundary for exceptional original indices.
import { lookupTables } from './lookup-tables.mjs';
import { textPointerWord } from '../data/rom-bytes.mjs';
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

const cache = new WeakMap();
// Where the table lies, for numbers past its end (the original reads the words beyond).
const TEXT_NUMBER_TABLE = 0x80d9b8;

function build(mem) {
  const table = lookupTables(mem).find((t) => t.name === 'text_numbers');
  return Object.freeze(
    table.values.map((label) => {
      if (!label) return 0;
      const [bank, offset] = label.split(':');
      return textPointerWord(bank, offset);
    }),
  );
}

// The text id of a text number.
function textsOf(mem) {
  let texts = cache.get(mem);
  if (!texts) cache.set(mem, (texts = build(mem)));
  return texts;
}
export function textOfNumber(mem, number) {
  const texts = textsOf(mem);
  if (number < texts.length) return texts[number];
  const at = (TEXT_NUMBER_TABLE + ((number << 1) & WORD_MASK)) & LONG_MASK;
  return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}

// Menu names wrap their doubled spell index; translated width fitting historically
// reads the unwrapped doubled index. Keep the two content aliases distinct.
function decodedText(mem, index, address) {
  if (mem.gameContent?.tables && Number.isInteger(index) && index >= 0) {
    const texts = textsOf(mem);
    if (index < texts.length) return texts[index];
  }
  return mem.read16(address);
}
export const spellNameText = (mem, number) => {
  const offset = (number << 1) & WORD_MASK;
  return decodedText(mem, offset / 2, TEXT_NUMBER_TABLE + offset);
};
export const spellWidthText = (mem, number) =>
  decodedText(mem, number, TEXT_NUMBER_TABLE + 2 * number);
