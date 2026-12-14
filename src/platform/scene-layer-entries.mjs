// Scene layer words (81:8EDF and 81:903E): interned stack, common flip,
// palette and priority. Geometry and depth selection remain in scene-load.mjs.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { TILE_PRIORITY } from '../constants/ppu.mjs';

const PALETTE_SHIFT_AFTER_SWAP = 2;
// Retain the original byte swap, including exceptional slot high bytes.
export const scenePaletteBits = (slot) =>
  (((slot & BYTE_MASK) << BYTE_BITS) | (slot >>> BYTE_BITS)) << PALETTE_SHIFT_AFTER_SWAP;

export function selectSceneLayer(state, name) {
  state.selectLayer(name);
  state.draw.layerBits = name === 'high' ? TILE_PRIORITY : 0;
}

export function writeSceneLayerStack(layer, offset, stack, palette, priority = 0) {
  layer.write(offset, stack | palette | priority);
}
