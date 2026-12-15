// Sprite occlusion work of the object sprite pass: one word per 8x8 cell around the
// object, a column per OCCLUSION_COLUMN_BYTES. The masks hold the wall mask, later
// each sprite part's priority; the tiles hold the wall tile to draw over the part.
// Presentation work, not game state (phase 5, presentation-retirement).
import { OCCLUSION_MASKS, OCCLUSION_TILES, ENTERED_OBJECT } from '../data/wram.mjs';
import { wordBuffers } from './word-buffers.mjs';

const WORD_BYTES = 2;
export const SPRITE_OCCLUSION_FIELDS = Object.freeze({
  occlusionMasks: Object.freeze({
    count: (OCCLUSION_TILES - OCCLUSION_MASKS) / WORD_BYTES,
    bytes: WORD_BYTES,
  }),
  occlusionTiles: Object.freeze({
    count: (ENTERED_OBJECT - OCCLUSION_TILES) / WORD_BYTES,
    bytes: WORD_BYTES,
  }),
});
export const SPRITE_OCCLUSION_LAYOUT = Object.freeze({
  occlusionMasks: OCCLUSION_MASKS,
  occlusionTiles: OCCLUSION_TILES,
});
const owner = wordBuffers(SPRITE_OCCLUSION_FIELDS, SPRITE_OCCLUSION_LAYOUT);
export const spriteOcclusion = owner.table,
  detachSpriteOcclusion = owner.detach;
export const SPRITE_OCCLUSION_OWNER = Object.freeze({ name: 'spriteOcclusion', ...owner });
