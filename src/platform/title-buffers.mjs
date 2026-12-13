// Presentation views share live bus storage with uploads and snapshots.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE } from '../state/objects.mjs';
import { namedBuffers } from '../state/named-buffers.mjs';
export const TITLE_RESOURCES = Object.freeze({
  sourceBase: W.WRAM,
  menuFont: W.MENU_FONT_TILES,
  prologueFont: W.PROLOGUE_FONT_TILES,
  prologueText: W.PROLOGUE_TEXT,
  prologueMap: W.PROLOGUE_TILEMAP,
  prologueMapBytes: W.PROLOGUE_TILEMAP_BYTES,
  palette: W.TITLE_PALETTE,
  spriteSource: FRONTEND_SPRITE_SOURCE,
});
// The prologue's and the title's buffers by name (state/named-buffers.mjs): the
// unpacked prologue text (read in data bank 7E) and font, the prologue tilemap and the title palette.
const titleBuffers = namedBuffers({
  prologueText: TITLE_RESOURCES.sourceBase + TITLE_RESOURCES.prologueText,
  prologueFont: TITLE_RESOURCES.prologueFont,
  prologueMap: TITLE_RESOURCES.prologueMap,
  palette: TITLE_RESOURCES.palette,
});
export const titleBuffer = titleBuffers.buffer,
  titleBufferAddress = titleBuffers.address;
