// Live font and text-code content: glyph widths, glyph row bytes and the text code
// tree. Reads stay live (translations and port edits may change the bytes); the
// tables' places remain a phase 4 boundary.
import { FONT } from '../data/font.mjs';
import { TEXT_TREE } from '../data/texts.mjs';
import { LOOKUP_TABLES } from '../data/tables.mjs';
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';

const GLYPH_WIDTHS = LOOKUP_TABLES.find((t) => t.name === 'glyph_widths').address;

// The pixel width of a character code; codes past the table read the following bytes.
export const glyphWidth = (mem, code) => mem.read8(GLYPH_WIDTHS + code);

// The width as the original's word read: the width and the next code's width above it.
export const glyphWidthWord = (mem, code) =>
  mem.read8(GLYPH_WIDTHS + code) | (mem.read8(GLYPH_WIDTHS + code + 1) << BYTE_BITS);

// A glyph row byte: index = code * 8 + row (bit 7 on the left).
export const glyphRow = (mem, index) => mem.read8(FONT + index);

// A text code tree word at a byte index (a word): a branch index, or a leaf with bit 15.
export const textTreeWord = (mem, index) =>
  mem.read8(TEXT_TREE + index) | (mem.read8(TEXT_TREE + index + 1) << BYTE_BITS);

// The next encoded text word at the source address, high byte first (the second byte
// carries into the next bank).
export const textSourceWord = (mem, at) =>
  (mem.read8(at) << BYTE_BITS) | mem.read8((at + 1) & LONG_MASK);
