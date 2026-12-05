// Font glyphs and metrics from loaded content, with selected-language overrides.
// The Huffman tree and encoded text sources remain a phase 4 boundary.
import { FONT } from '../data/font.mjs';
import { TEXT_TREE } from '../data/texts.mjs';
import { LOOKUP_TABLES } from '../data/tables.mjs';
import { decodeOnce, tableEntries } from '../data/named-tables.mjs';
import { TILE_SIZE } from '../constants/ppu.mjs';
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';

const GLYPH_WIDTHS = LOOKUP_TABLES.find((t) => t.name === 'glyph_widths').address;

// The pixel width of a character code; codes past the table read the following bytes.
export function glyphWidth(mem, code) {
  const translated = mem.languageData?.glyphs?.find((glyph) => glyph.code === code);
  if (translated?.width !== undefined) return translated.width;
  const widths = mem.gameContent
    ? decodeOnce(mem, 'font_widths', (image) =>
        image.gameContent.tables?.some((table) => table.name === 'glyph_widths')
          ? tableEntries({ gameContent: image.gameContent }, 'glyph_widths')
          : null,
      )
    : null;
  return widths?.[code] ?? mem.read8(GLYPH_WIDTHS + code);
}

// The width as the original's word read: the width and the next code's width above it.
export const glyphWidthWord = (mem, code) =>
  glyphWidth(mem, code) | (glyphWidth(mem, code + 1) << BYTE_BITS);

// A glyph row byte: index = code * 8 + row (bit 7 on the left).
export function glyphRow(mem, index) {
  const code = Math.floor(index / TILE_SIZE),
    row = index % TILE_SIZE,
    translated = mem.languageData?.glyphs?.find((glyph) => glyph.code === code);
  return (
    translated?.rows?.[row] ?? mem.gameContent?.fontGlyphs?.[code]?.[row] ?? mem.read8(FONT + index)
  );
}

// A text code tree word at a byte index (a word): a branch index, or a leaf with bit 15.
export const textTreeWord = (mem, index) =>
  mem.read8(TEXT_TREE + index) | (mem.read8(TEXT_TREE + index + 1) << BYTE_BITS);

// The next encoded text word at the source address, high byte first (the second byte
// carries into the next bank).
export const textSourceWord = (mem, at) =>
  (mem.read8(at) << BYTE_BITS) | mem.read8((at + 1) & LONG_MASK);
