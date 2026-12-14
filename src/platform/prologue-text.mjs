// Prologue glyphs keep flip bits and the low character byte; palette/priority
// bits are cleared. Tile fields: Book I PDF 205, A-10 (existing step 550 contract).
// Title playback supplies the live text cursor, scroll position and end delay.
import { titleBuffer, TITLE_RESOURCES } from './title-buffers.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { TILE_FLIP_BITS } from '../constants/ppu.mjs';
const FIRST_CHARACTER = 0x20,
  PROLOGUE_TILE_MASK = TILE_FLIP_BITS | BYTE_MASK,
  PROLOGUE_ROW_MASK = 0xfff8,
  PROLOGUE_ROW_SHIFT = 3,
  PROLOGUE_NEW_ROW = 0x780,
  PROLOGUE_ROW_COLUMNS = 0x20,
  PROLOGUE_ROW_END_MASK = 0x3e;
export function writePrologueCharacter(mem, offset, character = null) {
  let tile = 0;
  if (character !== null) {
    const glyph = (((character - FIRST_CHARACTER) & WORD_MASK) << 1) & WORD_MASK;
    tile = titleBuffer(mem, 'prologueFont').word(glyph) & PROLOGUE_TILE_MASK;
  }
  titleBuffer(mem, 'prologueMap').setWord(offset, tile);
}
// Write the next prologue text line, centred, into the tile row below the screen
// after the last line set the end delay and clear the row.
export function writePrologueLine(mem, state, endDelay) {
  let x =
    ((((state.prologueScroll & PROLOGUE_ROW_MASK) << PROLOGUE_ROW_SHIFT) & WORD_MASK) +
      PROLOGUE_NEW_ROW) &
    (TITLE_RESOURCES.prologueMapBytes - 1);
  const put = (character = null) => {
    writePrologueCharacter(mem, x, character);
    x = (x + 2) & WORD_MASK;
  };
  const text = titleBuffer(mem, 'prologueText').byte,
    read = state.prologueRead;
  if (text(read) === 0) state.prologueDelay = endDelay;
  else {
    let padding = PROLOGUE_ROW_COLUMNS,
      at = read;
    for (; text(at) !== 0; at = (at + 1) & WORD_MASK) padding = (padding - 1) & WORD_MASK;
    for (padding >>>= 1; ; put()) {
      padding = (padding - 1) & WORD_MASK;
      if (padding & WORD_SIGN) break;
    }
    for (at = read; text(at) !== 0; at = (at + 1) & WORD_MASK) {
      put(text(at));
    }
    state.prologueRead = at + 1;
    if ((x & PROLOGUE_ROW_END_MASK) === 0) return;
  }
  do put();
  while ((x & PROLOGUE_ROW_END_MASK) !== 0);
}
export const loadMenuFont = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.menuFont & WORD_MASK);
export const loadPrologueFont = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.prologueFont & WORD_MASK);
export const loadPrologueText = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.prologueText);
