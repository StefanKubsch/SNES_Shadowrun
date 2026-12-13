// Prologue glyphs keep flip bits and the low character byte; palette/priority
// bits are cleared. Tile fields: Book I PDF 205, A-10 (existing step 550 contract).
// Content, centring, row progression and scroll timing stay in frontend/title.mjs.
import { titleBuffer, TITLE_RESOURCES } from './title-buffers.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { TILE_FLIP_BITS } from '../constants/ppu.mjs';
const FIRST_CHARACTER = 0x20,
  PROLOGUE_TILE_MASK = TILE_FLIP_BITS | BYTE_MASK;
export const PROLOGUE_MAP_BYTES = TITLE_RESOURCES.prologueMapBytes;
export const prologueTextByte = (mem, offset) => titleBuffer(mem, 'prologueText').byte(offset);
export function writePrologueCharacter(mem, offset, character = null) {
  let tile = 0;
  if (character !== null) {
    const glyph = (((character - FIRST_CHARACTER) & WORD_MASK) << 1) & WORD_MASK;
    tile = titleBuffer(mem, 'prologueFont').word(glyph) & PROLOGUE_TILE_MASK;
  }
  titleBuffer(mem, 'prologueMap').setWord(offset, tile);
}
export const loadMenuFont = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.menuFont & WORD_MASK);
export const loadPrologueFont = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.prologueFont & WORD_MASK);
export const loadPrologueText = (mem, stream) =>
  unpackStream(mem, stream, TITLE_RESOURCES.prologueText);
