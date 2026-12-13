// Presentation views share live bus storage with uploads and snapshots.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE } from '../state/objects.mjs';
import { namedBuffers } from '../state/named-buffers.mjs';
export const START_MENU_RESOURCES = Object.freeze({
  font: W.MENU_FONT_TILES,
  map: W.MENU_TILEMAP,
  mapBytes: W.MENU_TILEMAP_BYTES,
  palette: W.TITLE_PALETTE,
  paletteBytes: W.TITLE_PALETTE_BYTES,
  stripes: W.TITLE_STRIPE_SOURCES,
  spriteSource: FRONTEND_SPRITE_SOURCE,
  textArgument: W.DP_MENU_TEXT,
});
// The menu's buffers by name (state/named-buffers.mjs): the unpacked menu font, the
// menu tilemap, the title palette (src/platform/start-menu-video.mjs) and the ten title
// stripe sources.
const menuBuffers = namedBuffers({
  font: START_MENU_RESOURCES.font,
  map: START_MENU_RESOURCES.map,
  palette: START_MENU_RESOURCES.palette,
  stripes: START_MENU_RESOURCES.stripes,
});
export const menuBuffer = menuBuffers.buffer;
