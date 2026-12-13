// Planar scene tile encoding at the presentation boundary. Four bitplanes retain
// their original read-before-write and clear-before-overlay order. Layout: existing
// Book I PDF 197 (A-2), PDF 207 (A-12), src/platform/scene-screen-video.mjs.
import { reversedBits } from './bit-reverse.mjs';
import { TILE_H_FLIP } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_SIGN } from '../constants/bits.mjs';
const PLANE_BYTES = 8,
  TILE_PLANES = 4,
  TILE_BYTES = 32,
  ROW_MASK = PLANE_BYTES - 1;

// The tile's rows as stored: a horizontally flipped tile reverses each byte, a
// vertically flipped one takes the rows bottom up (in pairs, swapped, without the
// horizontal flip).
function tileUnits(mem, cache, at, id) {
  const horizontal = (id & TILE_H_FLIP) !== 0,
    vertical = (id & WORD_SIGN) !== 0,
    size = horizontal ? 1 : 2,
    units = [];
  for (let offset = 0; offset < TILE_BYTES; offset += size) {
    let value = cache.readData(at + offset, size);
    if (horizontal) value = reversedBits(mem, value);
    else if (vertical) value = ((value & BYTE_MASK) << BYTE_BITS) | (value >>> BYTE_BITS);
    const row = offset & ROW_MASK,
      to = (offset & ~ROW_MASK) + (vertical ? PLANE_BYTES - size - row : row);
    units.push([to, value, size]);
  }
  return units;
}
export function copySceneTile(mem, cache, offset, id) {
  for (const [to, value, size] of tileUnits(mem, cache, offset, id))
    cache.writeComposed(to, value, size);
}

// Overlay tile id on the composed tile: its pixels replace the planes below (81:9490).
export function overlaySceneTile(mem, cache, offset, id) {
  const units = tileUnits(mem, cache, offset, id),
    size = units[0][2],
    perPlane = PLANE_BYTES / size;
  for (let row = 0; row < perPlane; row++) {
    const to = units[row][0];
    let mask = 0;
    for (let p = 0; p < TILE_PLANES; p++) mask |= units[p * perPlane + row][1];
    for (let p = 0; p < TILE_PLANES; p++) {
      const at = to + p * PLANE_BYTES;
      cache.writeComposed(at, cache.readComposed(at, size) & ~mask, size);
    }
    for (let p = 0; p < TILE_PLANES; p++) {
      const at = to + p * PLANE_BYTES;
      cache.writeComposed(at, cache.readComposed(at, size) | units[p * perPlane + row][1], size);
    }
  }
}
