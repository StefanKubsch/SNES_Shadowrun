// Font glyphs and metrics from loaded content, with selected-language overrides.
import { FONT } from '../data/font.mjs';
import { LOOKUP_TABLES } from '../data/tables.mjs';
import { tableOrMemoryByte } from '../data/named-tables.mjs';
import { TILE_SIZE } from '../constants/ppu.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';

const GLYPH_WIDTHS = LOOKUP_TABLES.find((t) => t.name === 'glyph_widths').address;

// The pixel width of a character code; codes past the table read the following bytes.
export function glyphWidth(mem, code) {
  const translated = mem.languageData?.glyphs?.[code];
  if (translated?.width !== undefined) return translated.width;
  return tableOrMemoryByte(mem, GLYPH_WIDTHS + code);
}

// The width as the original's word read: the width and the next code's width above it.
export const glyphWidthWord = (mem, code) =>
  glyphWidth(mem, code) | (glyphWidth(mem, code + 1) << BYTE_BITS);

// A glyph row byte: index = code * 8 + row (bit 7 on the left).
export function glyphRow(mem, index) {
  const code = Math.floor(index / TILE_SIZE),
    row = index % TILE_SIZE,
    translated = mem.languageData?.glyphs?.[code];
  return (
    translated?.rows?.[row] ?? mem.gameContent?.fontGlyphs?.[code]?.[row] ?? mem.read8(FONT + index)
  );
}
