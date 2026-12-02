// Window style sources: 80:FFAD holds three-byte steps of entries with the packed
// tiles' word and bank, then the colours' word and bank. Reads stay live and lazy;
// the encoded entries and colour bytes are phase 5 presentation contracts.
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const WINDOW_STYLES = 0x80ffad,
  STYLE_BYTES = 3,
  STYLE_TILES_BANK = 2,
  STYLE_COLOURS = 3,
  STYLE_COLOURS_BANK = 5,
  // Six colour bytes go to CGRAM.
  COLOUR_BYTES = 6;

const readByte = (mem, at) => mem.read8(at & LONG_MASK);
const readWord = (mem, at) => readByte(mem, at) | (readByte(mem, at + 1) << BYTE_BITS);

// The style's entry; the index is word arithmetic, the entry may cross the bank.
export function windowStyleSource(mem, style) {
  const entry = WINDOW_STYLES + ((style * STYLE_BYTES) & WORD_MASK);
  return {
    // The packed tiles' long address: the bank byte is read before the word.
    get tiles() {
      const bank = readByte(mem, entry + STYLE_TILES_BANK);
      return (bank << WORD_BITS) | readWord(mem, entry);
    },
    get colourBank() {
      return readByte(mem, entry + STYLE_COLOURS_BANK);
    },
    get colourOffset() {
      return readWord(mem, entry + STYLE_COLOURS);
    },
  };
}

// The style's colour bytes; the offset wraps within its bank. Returns the bytes and
// the offset after them, which the caller publishes as its source cursor.
export function windowStyleColours(mem, bank, offset) {
  const colours = [];
  for (let n = 0; n < COLOUR_BYTES; n++) {
    colours.push(mem.read8((bank << WORD_BITS) | offset));
    offset = (offset + 1) & WORD_MASK;
  }
  return { colours, end: offset };
}
