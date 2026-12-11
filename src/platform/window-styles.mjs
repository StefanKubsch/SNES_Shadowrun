// Window styles (81:AA9C) on the SNES picture: the style's packed tiles unpacked into
// the window map buffer as staging and sent after the font, and its six colour bytes.
// The source records and colours are loaded tables; exceptional indices keep lazy byte
// reads, with the tiles' bank observed before their offset.
import { tableByte } from '../data/named-tables.mjs';
import { paletteSourceByte } from './transfer-sources.mjs';
import { sendWindowStyle } from './game-screen-video.mjs';
import { FRAME_BUFFERS } from './frame-uploads.mjs';
import { streamOutputLength, unpackStream } from '../system/unpack.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const STYLE_BYTES = 3,
  STYLE_TILES_BANK = 2,
  STYLE_COLOURS = 3,
  STYLE_COLOURS_BANK = 5,
  COLOUR_BYTES = 6;

export function windowStyleSource(mem, style) {
  const entry = (style * STYLE_BYTES) & WORD_MASK,
    byte = (offset) => tableByte(mem, 'aa9c_sources', entry + offset),
    word = (offset) => byte(offset) | (byte(offset + 1) << BYTE_BITS);
  return {
    get tiles() {
      const bank = byte(STYLE_TILES_BANK);
      return (bank << WORD_BITS) | word(0);
    },
    get colourBank() {
      return byte(STYLE_COLOURS_BANK);
    },
    get colourOffset() {
      return word(STYLE_COLOURS);
    },
  };
}

// Colour cursors wrap within their bank and publish the offset after six bytes.
export function windowStyleColours(mem, bank, offset) {
  const colours = [];
  for (let n = 0; n < COLOUR_BYTES; n++) {
    colours.push(paletteSourceByte(mem, (bank << WORD_BITS) | offset));
    offset = (offset + 1) & WORD_MASK;
  }
  return { colours, end: offset };
}

// Show a window style: its tiles and colours. Returns the source of the window map
// that follows the colours (a long address: bank and offset).
export function showWindowStyle(mem, video, style) {
  const source = windowStyleSource(mem, style),
    tiles = source.tiles,
    bytes = streamOutputLength(mem, tiles);
  unpackStream(mem, tiles, FRAME_BUFFERS.windowMap);
  const bank = source.colourBank;
  const { colours, end } = windowStyleColours(mem, bank, source.colourOffset);
  sendWindowStyle(video, FRAME_BUFFERS.windowMap, bytes, colours);
  return end | (bank << WORD_BITS);
}
