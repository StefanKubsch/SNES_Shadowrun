// The text drawing's bit masks in bank 81: the bits left of a pixel offset (eight
// words), then the bits past a glyph width (nine words). Word index arithmetic is
// kept; the tables are a phase 5 presentation contract.
import { LOOKUP_TABLES } from '../data/tables.mjs';
import { BYTE_BITS, WORD_MASK } from '../constants/bits.mjs';

const OFFSET_MASKS = LOOKUP_TABLES.find((t) => t.name === 'text_masks').address,
  WIDTH_MASKS = OFFSET_MASKS + 0x10;

const word = (mem, at) => mem.read8(at) | (mem.read8(at + 1) << BYTE_BITS);

export const offsetMask = (mem, offset) => word(mem, OFFSET_MASKS + ((offset << 1) & WORD_MASK));
export const widthMask = (mem, width) => word(mem, WIDTH_MASKS + ((width << 1) & WORD_MASK));
