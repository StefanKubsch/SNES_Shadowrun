// Scene layer words (81:8EDF and 81:903E): interned stack, common flip,
// palette and priority. Geometry and depth selection remain in scene-load.mjs.
import { BYTE_BITS, BYTE_MASK, WORD_SIGN } from '../constants/bits.mjs';
import {
  TILE_PRIORITY,
  TILE_FLIP_BITS,
  TILE_NAME_MASK,
  TILE_PALETTE_BITS,
  TILE_H_FLIP,
} from '../constants/ppu.mjs';

const PALETTE_SHIFT_AFTER_SWAP = 2,
  STACK_TILES = 3;

// Object and part flags use a source sign bit; pending tiles use the horizontal
// flip bit. Keep these shared publications at their original call sites.
export const sceneObjectFlip = (object) => (object & WORD_SIGN ? TILE_H_FLIP : 0);
export const scenePartFlip = (part, objectFlip) => sceneObjectFlip(part) ^ objectFlip;
export const sceneObjectRowsReversed = (flip) => (flip & TILE_H_FLIP) !== 0;
export function writeScenePartTile(draw, tile) {
  draw.tile = tile ^ draw.partFlip;
}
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

// Decode an occupied cell into the shared pending triple (81:903E). A missing
// second tile ends the stack even if its stored third word is nonzero. Depth
// insertion remains in the game and consumes the returned number of tiles.
export function readSceneCellStack(state, tiles, old) {
  const stack = (old & TILE_NAME_MASK) << 1,
    flip = old & TILE_FLIP_BITS;
  state.draw.tilePalette = old & TILE_PALETTE_BITS;
  if (flip) state.scratch = flip;
  tiles.first = tiles.entry(stack).first ^ flip;
  const second = tiles.entry(stack).second,
    third = second ? tiles.entry(stack).third : 0;
  tiles.second = second ? second ^ flip : 0;
  tiles.third = third ? third ^ flip : 0;
  return !second ? 1 : !third ? 2 : STACK_TILES;
}
