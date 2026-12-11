// Loaded lookup tables as plain unsigned numbers, preserving edited values.
import { LOOKUP_TABLES } from './tables.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_MASK, WORD_BITS } from '../constants/bits.mjs';
import { contentRecordAt } from '../content/record-ranges.mjs';

const DOUBLE_WORD_BYTES = 4;
const WIDTHS = { 1: 1, 2: 2, 4: 4, s2: 2, hex: 2, text: 2, pointer: 2, long: 3 };
const BY_NAME = new Map(LOOKUP_TABLES.map((t) => [t.name, t]));

// The entries of the table name: bytes, words (signed values in two's complement)
// or longer numbers, little-endian as in the image.
export function tableEntries(mem, name) {
  let values =
    mem.gameContent?.tableRecords?.get(name) ??
    mem.gameContent?.tables?.find((entry) => entry.name === name)?.values;
  if (!values) throw Error(`loaded_table_required:${name}`);
  // Language selection patches glyph metrics for the selected font. Keep those
  // overrides on top of the original asset, including switching back to English.
  if (name === 'glyph_widths' && mem.languageData) {
    values = values.slice();
    for (const glyph of Object.values(mem.languageData.glyphs)) values[glyph.code] = glyph.width;
  }
  return values;
}
// Regular numeric entries share the loaded arrays and bounds check. Exceptional queries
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
    return tableEntries(mem, name)[index];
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

// Presentation byte readers: a loaded table byte, or the live byte outside every
// table (the byte after a table's end), distinct from wave loads.
export const tableByte = (mem, name, index) =>
  tableOrMemoryByte(mem, BY_NAME.get(name).address + index);

// The tables by cartridge address, for transfers whose source is a table byte (the
// fill bytes of fixed-source DMA). Tables do not overlap.
const SPANS = LOOKUP_TABLES.map((t) => ({ ...t, token: t.address, end: t.address + t.length }));
SPANS.sort((a, b) => a.token - b.token);

// The loaded byte at a cartridge address inside a table, or undefined. Transfers read
// the asset value itself, without the language glyph-width overlay.
export function tableSourceByte(mem, address) {
  const span = contentRecordAt(SPANS, address),
    values = span && mem.gameContent?.tableRecords?.get(span.name);
  if (!values) return undefined;
  const offset = address - span.token,
    width = WIDTHS[span.size];
  return (values[Math.floor(offset / width)] >>> ((offset % width) * BYTE_BITS)) & BYTE_MASK;
}

// A loaded table byte or word, or the live bytes outside every table.
export const tableOrMemoryByte = (mem, address) =>
  tableSourceByte(mem, address) ?? mem.read8(address);
export const tableOrMemoryWord = (mem, at) =>
  tableOrMemoryByte(mem, at & LONG_MASK) |
  (tableOrMemoryByte(mem, (at + 1) & LONG_MASK) << BYTE_BITS);

// Presentation word sources: two byte reads, loaded inside the table.
export const tableByteWord = (mem, name, offset) =>
  tableByte(mem, name, offset) | (tableByte(mem, name, offset + 1) << BYTE_BITS);
