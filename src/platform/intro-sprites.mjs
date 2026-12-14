// The intro and title objects on the SNES picture: their sprite buffer
// (src/state/intro-objects.mjs) into the OAM, sprite grids as OAM entries, and
// the unused entries hidden at X FF and Y F0 (Book I PDF 198, A-3).
import {
  sendFrontendSprites,
  clearFrontendSpriteSizes,
  frontendSpriteByte,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from './sprite-buffer.mjs';
import { tableAt } from '../content/table-value.mjs';
import { taskStop } from '../system/task-stop.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  SCREEN_WIDTH,
  TILE_SIZE,
} from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

const HIGH_TABLE_SLOTS = 4,
  SHEET_ROW_CHARACTERS = 16,
  OAM_HIDDEN = 0xf0ff,
  // The palette and priority in the name word (the attribute byte's bits 1-3 and 4-5).
  NAME_PALETTE_SHIFT = 9,
  NAME_PRIORITY_SHIFT = 12;

// The intro sprite buffer into the OAM.
export function sendIntroSprites(video, wram) {
  sendFrontendSprites(video, wram);
}
// The grid sprite at the OAM byte offset at: the character name word (the character
// added to the palette and priority bits of look, as the original adds to its
// attribute word), X bit 8 for a column of 256 or more (or negative), then the column and
// top line. As in the original, the X bit 8 goes to the high table byte of the offset's
// low byte: objects 64-127 set the bits of objects 0-63. Returns the next offset; past
// the low table the original writes on into the high table and beyond.
export function setIntroGridSprite(tables, wram, at, column, top, look, character) {
  if (at >= OAM_LOW_TABLE_BYTES) taskStop('intro_oam_frontier', { at });
  const attributes = (look.palette << NAME_PALETTE_SHIFT) | (look.priority << NAME_PRIORITY_SHIFT);
  setFrontendSpriteWord(wram, 'entries', at + OAM_NAME_BYTE, (attributes + character) & WORD_MASK);
  if (column >>> BYTE_BITS) {
    const object = (at & BYTE_MASK) / OAM_ENTRY_BYTES,
      byte = Math.floor(object / HIGH_TABLE_SLOTS);
    setFrontendSpriteByte(
      wram,
      'sizes',
      byte,
      frontendSpriteByte(wram, 'sizes', byte) |
        tableAt(tables.spriteXBits, object % HIGH_TABLE_SLOTS),
    );
  }
  setFrontendSpriteByte(wram, 'entries', at, column & BYTE_MASK);
  setFrontendSpriteByte(wram, 'entries', at + 1, top & BYTE_MASK);
  return at + OAM_ENTRY_BYTES;
}
// Draw sprite picture as a grid of 8x8 objects with its top left corner offset from
// x, y, from OAM byte offset at with the palette and priority of look.
// A grid not on screen horizontally is skipped. Returns the next OAM offset.
export function drawIntroSpriteGrid(m, picture, x, y, look, at) {
  const t = m.mem.gameContent.cinematicTables.intro,
    columns = tableAt(t.columns, picture),
    width = (columns * TILE_SIZE) & WORD_MASK,
    left = (x - tableAt(t.left, picture)) & WORD_MASK;
  if (((left + width) & WORD_MASK) >= ((width + SCREEN_WIDTH) & WORD_MASK)) return at;
  let top = (y - tableAt(t.top, picture)) & WORD_MASK,
    character = tableAt(t.characters, picture),
    rows = tableAt(t.rows, picture);
  do {
    let column = left,
      name = character,
      count = columns;
    do {
      at = setIntroGridSprite(t, m.wram, at, column, top, look, name);
      name = (name + 1) & WORD_MASK;
      column = (column + TILE_SIZE) & WORD_MASK;
      count = (count - 1) & WORD_MASK;
    } while (count !== 0);
    top = (top + TILE_SIZE) & WORD_MASK;
    character = (character + SHEET_ROW_CHARACTERS) & WORD_MASK;
    rows = (rows - 1) & WORD_MASK;
  } while (rows !== 0);
  return at;
}

// Hide the sprites from at to the end of the low table.
export function hideIntroSprites(wram, at) {
  if (at >= OAM_LOW_TABLE_BYTES) taskStop('intro_oam_frontier', { at });
  for (; at < OAM_LOW_TABLE_BYTES; at += OAM_ENTRY_BYTES)
    setFrontendSpriteWord(wram, 'entries', at, OAM_HIDDEN);
}

export const clearIntroSpriteSizes = clearFrontendSpriteSizes;
