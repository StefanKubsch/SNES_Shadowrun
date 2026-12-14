// Palette slots, cycle state and scene/object upload lists share this platform owner.
// The ninth object upload word continues directly into the object palette slots;
// projection and byte access use the same live arrays as the frame transfers.
import { workOwner } from '../state/work-owner.mjs';

const SCENE_LIST = 0x0cfe,
  OBJECT_LIST = 0x17d6,
  LIST_WORDS = 8;
const words = Object.freeze({ count: LIST_WORDS, bytes: 2, stride: 2 });
export const PALETTE_BUFFER_FIELDS = Object.freeze({
  paletteList: words,
  objectPaletteList: words,
  colourRequest: Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  colourPhase: Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  paletteEnd: Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  paletteSlots: Object.freeze({ count: 74, bytes: 2, stride: 2 }),
  paletteStep: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  paletteProgress: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  paletteDirection: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  paletteBytes: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  paletteTable: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  cycleCount: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  paletteIndex: Object.freeze({ count: 2, bytes: 2, stride: 2 }),
  objectPaletteSlots: Object.freeze({ count: 70, bytes: 2, stride: 2 }),
});
const PALETTE_LAYOUT = Object.freeze({
  paletteList: SCENE_LIST,
  objectPaletteList: OBJECT_LIST,
  colourRequest: 0x1fdc,
  colourPhase: 0x1fde,
  paletteEnd: 0x1cbc,
  paletteSlots: 0x1c980,
  paletteStep: 0x1cbe,
  paletteProgress: 0x1cc2,
  paletteDirection: 0x1cc6,
  paletteBytes: 0x1cca,
  paletteTable: 0x1cce,
  cycleCount: 0x1cd2,
  paletteIndex: 0x1cd6,
  objectPaletteSlots: 0x17e6,
});
const owner = workOwner(PALETTE_BUFFER_FIELDS, PALETTE_LAYOUT);
export const paletteBuffers = owner.table,
  detachPaletteBuffers = owner.detach;
export const PALETTE_BUFFER_OWNER = Object.freeze({ name: 'paletteBuffers', ...owner });
