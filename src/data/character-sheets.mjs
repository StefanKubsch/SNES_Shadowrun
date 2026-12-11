// Editable uncompressed character ranges and indexed pixel sheets. Planar
// encoding belongs to the presentation boundary; compatibility placement and
// authoring share the lossless codec below (ROM-FREE.md).
import { VmFault } from '../vm/memory.mjs';
import { HEX_RADIX } from '../constants/bits.mjs';
import { PLANE_PAIR_BYTES, TILE_SIZE } from '../constants/ppu.mjs';

export const CHARACTER_FORMATS = { obj4: 4, bg4: 4, bg2: 2 };
export const CHARACTER_SHEET_WIDTH = 128;
const PER_ROW = CHARACTER_SHEET_WIDTH / 8;

export const planes = (format) => {
  const bpp = CHARACTER_FORMATS[format];
  if (!bpp) throw new VmFault('sheet_format_required');
  return bpp;
};
const rowsOf = (n) => Math.ceil(n / PER_ROW);

// Character n of an item whose first character is on sheet row `row`.
export const origin = (row, n) => [
  (n % PER_ROW) * TILE_SIZE,
  (row + Math.floor(n / PER_ROW)) * TILE_SIZE,
];
// Byte of plane p in row y of a character.
export const planeByte = (p, y) => (p >> 1) * PLANE_PAIR_BYTES + y * 2 + (p & 1);
export const LEFT_PIXEL_BIT = TILE_SIZE - 1;

// The sheet height and first row of each item ({format, tiles}), per format.
export function sheetLayout(items) {
  const rows = Object.fromEntries(Object.keys(CHARACTER_FORMATS).map((f) => [f, 0]));
  const first = items.map(({ format, tiles }) => {
    planes(format);
    const row = rows[format];
    rows[format] += rowsOf(tiles);
    return row;
  });
  return {
    first,
    heights: Object.fromEntries(Object.entries(rows).map(([f, r]) => [f, r * TILE_SIZE])),
  };
}

// The bytes of each item ({format, tiles}) from the sheets ({width, height, pixels} per format).
export function sheetsToCharacters(items, sheets) {
  const { first, heights } = sheetLayout(items);
  for (const [format, height] of Object.entries(heights)) {
    const sheet = sheets[format];
    if (height && (!sheet || sheet.width !== CHARACTER_SHEET_WIDTH || sheet.height !== height))
      throw new VmFault('sheet_size_required');
  }
  return items.map(({ format, tiles }, i) => {
    const bpp = planes(format),
      pixels = sheets[format].pixels,
      bytes = new Uint8Array(tiles * bpp * TILE_SIZE);
    for (let n = 0; n < tiles; n++) {
      const [x0, y0] = origin(first[i], n),
        at = n * bpp * TILE_SIZE;
      for (let y = 0; y < TILE_SIZE; y++)
        for (let x = 0; x < TILE_SIZE; x++) {
          const v = pixels[(y0 + y) * CHARACTER_SHEET_WIDTH + x0 + x];
          if (v >> bpp) throw new VmFault('sheet_pixel_range_required', i);
          for (let p = 0; p < bpp; p++)
            bytes[at + planeByte(p, y)] |= ((v >> p) & 1) << (LEFT_PIXEL_BIT - x);
        }
    }
    return bytes;
  });
}

// The characters of the sheets as transfer records, sorted by source address. Only
// tools copy them into the cartridge image (tools/image-content.mjs).
export const characterSources = (ranges, sheets) =>
  sheetsToCharacters(ranges, sheets)
    .map((bytes, i) => {
      const token = parseInt(ranges[i].address.replace(':', ''), HEX_RADIX);
      return { token, end: token + bytes.length, bytes };
    })
    .sort((a, b) => a.token - b.token);
