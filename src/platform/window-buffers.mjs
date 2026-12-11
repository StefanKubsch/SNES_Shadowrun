// The window map and the text mask: two presentation buffers in work RAM that the game
// NMI sends to the text layer (frame-uploads.mjs). The platform owns their storage: this
// owner is registered in the state owner registry (src/state/state-owners.mjs), so the
// byte boundary routes their bytes here and the diagnostic projection (tools/to-wram.mjs)
// writes them back at their original addresses. The window map holds one BG3 map word
// per cell (window-map.mjs, state-bar-tiles.mjs); the text mask holds the composed text
// tiles in their 2 bits per pixel form (text-masks.mjs).
import { WINDOW_MAP_BUFFER } from '../data/wram.mjs';
import { workOwner } from '../state/work-owner.mjs';

// The text mask follows the window map; its span ends at the camera row buffers.
export const TEXT_MASK_BUFFER = 0x2ae0;
const MAP_WORDS = 0x740 / 2,
  MASK_BYTES = 0x200;

const field = (count, bytes) => Object.freeze({ count, bytes });
export const WINDOW_BUFFER_FIELDS = Object.freeze({
  map: field(MAP_WORDS, 2),
  mask: field(MASK_BYTES, 1),
});
export const WINDOW_BUFFER_LAYOUT = Object.freeze({
  map: WINDOW_MAP_BUFFER,
  mask: TEXT_MASK_BUFFER,
});
const owner = workOwner(WINDOW_BUFFER_FIELDS, WINDOW_BUFFER_LAYOUT);
export const windowBuffers = owner.table,
  detachWindowBuffers = owner.detach;
// The registry entry (src/state/state-owners.mjs).
export const WINDOW_BUFFER_OWNER = Object.freeze({ name: 'windowBuffers', ...owner });
