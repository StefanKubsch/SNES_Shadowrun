// Original extraction of character sheets (tools only): VRAM character sources and
// tile streams into editable pixel sheets, and the merged VRAM source ranges. The
// inverse directions, which build the cartridge from the sheets, stay in src/data.
import { VmFault } from '../src/vm/memory.mjs';
import { WORD_BITS } from '../src/constants/bits.mjs';
import { TILE_SIZE } from '../src/constants/ppu.mjs';
import {
  planes,
  origin,
  planeByte,
  sheetLayout,
  LEFT_PIXEL_BIT,
  CHARACTER_SHEET_WIDTH,
} from '../src/data/character-sheets.mjs';
import {
  SHEET,
  TILES_PER_STREAM,
  TILE_PLANES,
  TILE_BYTES,
  tileOrigin,
} from '../src/data/tiles.mjs';

// Characters of each item ({format, bytes}) into one pixel sheet per used format.
export function charactersToSheets(items) {
  const list = items.map(({ format, bytes }) => {
    const unit = planes(format) * TILE_SIZE;
    if (bytes.length % unit) throw new VmFault('vram_length_required');
    return { format, tiles: bytes.length / unit };
  });
  const { first, heights } = sheetLayout(list),
    sheets = {};
  for (const [format, height] of Object.entries(heights))
    if (height) sheets[format] = new Uint8Array(CHARACTER_SHEET_WIDTH * height);
  items.forEach(({ format, bytes }, i) => {
    const bpp = planes(format),
      pixels = sheets[format];
    for (let n = 0; n < list[i].tiles; n++) {
      const [x0, y0] = origin(first[i], n),
        at = n * bpp * TILE_SIZE;
      for (let y = 0; y < TILE_SIZE; y++)
        for (let x = 0; x < TILE_SIZE; x++) {
          let v = 0;
          for (let p = 0; p < bpp; p++)
            v |= ((bytes[at + planeByte(p, y)] >> (LEFT_PIXEL_BIT - x)) & 1) << p;
          pixels[(y0 + y) * CHARACTER_SHEET_WIDTH + x0 + x] = v;
        }
    }
  });
  return { tiles: list.map((l) => l.tiles), sheets };
}

// [cpu, length, format] ranges in address order, overlapping or touching
// ranges of one format and bank joined (the probe ranges, the character
// sources of the object pictures, src/data/pictures.mjs, and C06B_SOURCES).
export function mergeVramRanges(ranges) {
  const out = [];
  for (const [cpu, length, format] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && cpu <= last[0] + last[1] && cpu >> WORD_BITS === last[0] >> WORD_BITS) {
      if (last[2] !== format) throw new VmFault('vram_format_conflict', cpu);
      last[1] = Math.max(last[1], cpu + length - last[0]);
    } else out.push([cpu, length, format]);
  }
  return out;
}

// The 128 bytes of a stream into the pixels of its four tiles n0..n0+3 in a sheet.
export function streamToSheet(data, pixels, stream) {
  for (let t = 0; t < TILES_PER_STREAM; t++) {
    const [x0, y0] = tileOrigin(stream, t);
    for (let y = 0; y < TILE_SIZE; y++)
      for (let x = 0; x < TILE_SIZE; x++) {
        let v = 0;
        for (let p = 0; p < TILE_PLANES; p++)
          v |= ((data[t * TILE_BYTES + p * TILE_SIZE + y] >> (LEFT_PIXEL_BIT - x)) & 1) << p;
        pixels[(y0 + y) * SHEET + x0 + x] = v;
      }
  }
}
