// Original picture extraction stays in tools; the product consumes loaded records.
import { VmFault } from '../src/vm/memory.mjs';
import { label } from '../src/data/rom-bytes.mjs';
import { PICTURE_RUNS } from '../src/data/pictures.mjs';
import {
  BYTE_BITS,
  BYTE_SIGN,
  HEX_RADIX,
  NIBBLE_BITS,
  NIBBLE_MASK,
  WORD_BITS,
} from '../src/constants/bits.mjs';
const SOURCE_FIRST_BANK = 0x8e,
  SOURCE_BANK_MASK = 0x3f,
  SOURCE_OFFSET_MASK = 0xffc0,
  TILE_PAIR_BYTES = 4,
  LAYOUT_HEIGHT = 1,
  LAYOUT_GRID = 2,
  LAYOUT_CELLS = 3,
  CELL_EMPTY = 0x20,
  CELL_SHADOW = 7;
const tile = (w) =>
  label(((SOURCE_FIRST_BANK + (w & SOURCE_BANK_MASK)) << WORD_BITS) | (w & SOURCE_OFFSET_MASK));

function readPicture(read8, p) {
  const n = read8(p),
    word = (c) => read8(c) | (read8(c + 1) << BYTE_BITS),
    L = p + 1 + TILE_PAIR_BYTES * n;
  const tiles = Array.from({ length: n }, (_, k) => [
    tile(word(p + 1 + TILE_PAIR_BYTES * k)),
    tile(word(p + 1 + 2 + TILE_PAIR_BYTES * k)),
  ]);
  const rows = read8(L + LAYOUT_GRID) >> NIBBLE_BITS,
    columns = read8(L + LAYOUT_GRID) & NIBBLE_MASK;
  const cells = Array.from({ length: rows * columns }, (_, k) => read8(L + LAYOUT_CELLS + k));
  if (cells.filter((c) => !(c & CELL_EMPTY)).length !== n || !cells.length)
    throw new VmFault('picture_layout_required', p);
  const shadow = cells[0] & CELL_SHADOW ? (read8(p - 1) ^ BYTE_SIGN) - BYTE_SIGN : null;
  return {
    picture: {
      address: label(p),
      shadow,
      tiles,
      width: read8(L),
      height: read8(L + LAYOUT_HEIGHT),
      rows,
      columns,
      cells,
    },
    start: shadow === null ? p : p - 1,
    end: L + LAYOUT_CELLS + cells.length,
  };
}

// Every picture start that a frame names, read run by run.
// The 64-byte OBJ character sources the pictures name, as [cpu, 64, 'obj4']
// ranges for the VRAM tile sheets (src/data/character-sheets.mjs).
const SOURCE_BYTES = 64;
export const pictureSources = (pictures) =>
  [...new Set(pictures.flatMap((p) => p.tiles.flat()))].map((t) => [
    parseInt(t.replace(':', ''), HEX_RADIX),
    SOURCE_BYTES,
    'obj4',
  ]);
// C06B sends 2 x 40 bytes of OBJ characters from 8D:FB78, FBF8 or FC78 by the gate
// 7E:01E8; the probe saw only FB78 and FBF8.
export const C06B_SOURCES = [0x8dfb78, 0x8dfbf8, 0x8dfc78].map((cpu) => [cpu, 0x80, 'obj4']);

export function readPictures(read8, frames) {
  const starts = [...new Set(frames)]
    .map((t) => parseInt(t.replace(':', ''), HEX_RADIX))
    .sort((a, b) => a - b);
  const pictures = [];
  for (const [start, end] of PICTURE_RUNS) {
    let at = start;
    for (const p of starts.filter((p) => p >= start && p < end)) {
      const r = readPicture(read8, p);
      if (r.start !== at) throw new VmFault('picture_layout_required', p);
      pictures.push(r.picture);
      at = r.end;
    }
    if (at !== end) throw new VmFault('picture_layout_required', at);
  }
  return pictures;
}
