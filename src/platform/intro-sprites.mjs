// The intro and title objects on the SNES picture: their sprite buffer
// (src/state/intro-objects.mjs) into the OAM, one sprite of a grid as an OAM entry, and
// the unused entries hidden at X FF and Y F0 (Book I PDF 198, A-3).
import { sendFrontendSprites } from './sprite-buffer.mjs';
import { tableAt } from '../content/table-value.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { INTRO_SPRITE_SOURCE } from '../state/intro-objects.mjs';
import { OAM_ENTRY_BYTES, OAM_LOW_TABLE_BYTES, OAM_NAME_BYTE } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

const HIGH_TABLE_SLOTS = 4,
  OAM_HIDDEN = 0xf0ff,
  // The palette and priority in the name word (the attribute byte's bits 1-3 and 4-5).
  NAME_PALETTE_SHIFT = 9,
  NAME_PRIORITY_SHIFT = 12;

// The intro sprite buffer into the OAM.
export function sendIntroSprites(video, wram) {
  sendFrontendSprites(video, wram, INTRO_SPRITE_SOURCE);
}
// The grid sprite at the OAM byte offset at: the character name word (the character
// added to the palette and priority bits of look, as the original adds to its
// attribute word), X bit 8 for a column of 256 or more (or negative), then the column and
// top line. As in the original, the X bit 8 goes to the high table byte of the offset's
// low byte: objects 64-127 set the bits of objects 0-63. Returns the next offset; past
// the low table the original writes on into the high table and beyond.
export function setIntroGridSprite(tables, state, at, column, top, look, character) {
  if (at >= OAM_LOW_TABLE_BYTES) taskStop('intro_oam_frontier', { at });
  const attributes = (look.palette << NAME_PALETTE_SHIFT) | (look.priority << NAME_PRIORITY_SHIFT);
  state.writeSpriteWord(at + OAM_NAME_BYTE, (attributes + character) & WORD_MASK);
  if (column >>> BYTE_BITS) {
    const object = (at & BYTE_MASK) / OAM_ENTRY_BYTES,
      byte = Math.floor(object / HIGH_TABLE_SLOTS);
    state.writeSizeByte(
      byte,
      state.readSizeByte(byte) | tableAt(tables.spriteXBits, object % HIGH_TABLE_SLOTS),
    );
  }
  state.writeSpriteByte(at, column & BYTE_MASK);
  state.writeSpriteByte(at + 1, top & BYTE_MASK);
  return at + OAM_ENTRY_BYTES;
}
// Hide the sprites from at to the end of the low table.
export function hideIntroSprites(state, at) {
  if (at >= OAM_LOW_TABLE_BYTES) taskStop('intro_oam_frontier', { at });
  for (; at < OAM_LOW_TABLE_BYTES; at += OAM_ENTRY_BYTES) state.writeSpriteWord(at, OAM_HIDDEN);
}
