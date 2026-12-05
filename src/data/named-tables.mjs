// Loaded lookup tables as plain unsigned numbers. Raw-ROM tools retain the image
// reader; live content uses decoded records and preserves edited table values.
import { LOOKUP_TABLES, numericTableValues } from './tables.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_MASK, WORD_BITS } from '../constants/bits.mjs';

const DOUBLE_WORD_BYTES = 4;
const WIDTHS = { 1: 1, 2: 2, 4: 4, s2: 2, hex: 2, text: 2, pointer: 2, long: 3 };
const BY_NAME = new Map(LOOKUP_TABLES.map((t) => [t.name, t]));

// The entries of the table name: bytes, words (signed values in two's complement)
// or longer numbers, little-endian as in the image.
export function tableEntries(mem, name) {
  const table = mem.gameContent?.tables?.find((entry) => entry.name === name);
  if (table) {
    const values = numericTableValues(table);
    // Language selection patches glyph metrics for the selected font. Keep those
    // overrides on top of the original asset, including switching back to English.
    if (name === 'glyph_widths' && mem.languageData)
      for (const glyph of mem.languageData.glyphs) values[glyph.code] = glyph.width;
    return values;
  }
  const { address, size, count } = BY_NAME.get(name),
    width = WIDTHS[size];
  return Array.from({ length: count }, (_, n) => {
    let value = 0;
    for (let b = width - 1; b >= 0; b--)
      value = value * (1 << BYTE_BITS) + mem.read8(address + n * width + b);
    return value;
  });
}
// Compute once per loaded content identity and key. Distinct content catalogues
// can share a compatibility image without sharing their decoded values.
const decoded = new WeakMap();
export function decodeOnce(mem, key, decode) {
  const source = mem.gameContent ?? mem.rom;
  let byKey = decoded.get(source);
  if (!byKey) decoded.set(source, (byKey = new Map()));
  if (!byKey.has(key)) byKey.set(key, decode(mem));
  return byKey.get(key);
}

// Regular numeric entries share one cache and bounds check. Exceptional queries
// keep the consumer's original single-word bus call and long carry.
function loadedValue(mem, name, index, width) {
  const table = BY_NAME.get(name);
  if (
    mem.gameContent?.tables &&
    WIDTHS[table.size] === width &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < table.count
  )
    return decodeOnce(mem, name, (source) => tableEntries(source, name))[index];
}
export const rawTableWord = (mem, name, offset) =>
  mem.read16((BY_NAME.get(name).address + offset) & LONG_MASK);
export function tableWord(mem, name, offset) {
  const word = loadedValue(mem, name, offset / 2, 2);
  if (word !== undefined) return word;
  const value =
    offset % 2 === 0
      ? loadedValue(mem, name, Math.floor(offset / DOUBLE_WORD_BYTES), DOUBLE_WORD_BYTES)
      : undefined;
  if (value !== undefined)
    return offset % DOUBLE_WORD_BYTES ? value >>> WORD_BITS : value & WORD_MASK;
  return rawTableWord(mem, name, offset);
}
// Wave consumers historically load a word and keep only its low byte.
export const tableLowByte = (mem, name, index) =>
  loadedValue(mem, name, index, 1) ?? rawTableWord(mem, name, index) & BYTE_MASK;

// Presentation byte readers keep their single-byte fallback distinct from wave loads.
export const tableByte = (mem, name, index) =>
  loadedValue(mem, name, index, 1) ?? mem.read8(BY_NAME.get(name).address + index);
