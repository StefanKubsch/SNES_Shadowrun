// Text references (docs/READABLE-GAME.md, step 478): the printer, the width measure and
// the menu lists take a loaded text's index from 1 (gameContent.textReferences, the shared
// reference codec over the original text ids). Content keeps the original ids, so its
// queries encode them; a reference that names no loaded text decodes to an original id,
// whose bits FE69 decodes at its address (or a port text). Scripts and natives name many
// texts by a number, from the shared loaded numeric tables, with a byte boundary for
// exceptional original indices.
import { tableEntries } from '../data/named-tables.mjs';
import { eachEncodedPair } from './encoded-text.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

// The reference of an original text id, and the original id of a reference.
export const textReference = (mem, id) => encodeReference(mem.gameContent?.textReferences, id);
export const textId = (mem, reference) =>
  decodeReference(mem.gameContent?.textReferences, reference);

// Exceptional numbers retain the original table's word boundary.
const TEXT_NUMBER_TABLE = 0x80d9b8;
const textsOf = (mem) => tableEntries(mem, 'text_numbers');
export function textOfNumber(mem, number) {
  const texts = textsOf(mem);
  if (number < texts.length) return textReference(mem, texts[number]);
  const at = (TEXT_NUMBER_TABLE + ((number << 1) & WORD_MASK)) & LONG_MASK;
  return textReference(mem, mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS));
}

// Menu names wrap their doubled spell index; translated width fitting historically
// reads the unwrapped doubled index. Keep the two content aliases distinct.
function decodedText(mem, index, address) {
  if (mem.gameContent?.tables && Number.isInteger(index) && index >= 0) {
    const texts = textsOf(mem);
    if (index < texts.length) return textReference(mem, texts[index]);
  }
  return textReference(mem, mem.read16(address));
}
export const spellNameText = (mem, number) => {
  const offset = (number << 1) & WORD_MASK;
  return decodedText(mem, offset / 2, TEXT_NUMBER_TABLE + offset);
};
export const spellWidthText = (mem, number) =>
  decodedText(mem, number, TEXT_NUMBER_TABLE + 2 * number);

// Visit each character pair FE69 decodes for a text reference (first character in the
// high byte) until visit returns true: a loaded text, a port text, or the encoded bits at
// the original id's address.
export function eachTextPair(mem, reference, visit) {
  let pairs = mem.gameContent?.texts?.[reference - 1];
  if (!pairs) {
    const id = textId(mem, reference);
    pairs = mem.portTextPairs?.get(id);
    if (!pairs) return eachEncodedPair(mem, id, visit);
  }
  for (const pair of pairs) if (visit(pair)) return;
}
