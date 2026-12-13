// The scene and object palette upload lists, consumed by frame-uploads.mjs.
// Storage belongs to the platform; palette allocation and cycle state stay in the
// scene owner. Object uploads past the eight list words continue into the scene
// owner's object palette slots (state/palettes.mjs), preserving the original alias.
import { workOwner } from '../state/work-owner.mjs';

const SCENE_LIST = 0x0cfe,
  OBJECT_LIST = 0x17d6,
  LIST_WORDS = 8;
const words = Object.freeze({ count: LIST_WORDS, bytes: 2, stride: 2 });
export const PALETTE_BUFFER_FIELDS = Object.freeze({
  paletteList: words,
  objectPaletteList: words,
});
const owner = workOwner(
  PALETTE_BUFFER_FIELDS,
  Object.freeze({ paletteList: SCENE_LIST, objectPaletteList: OBJECT_LIST }),
);
export const paletteBuffers = owner.table,
  detachPaletteBuffers = owner.detach;
export const PALETTE_BUFFER_OWNER = Object.freeze({ name: 'paletteBuffers', ...owner });
