// Original font, tile, tileset, object and VRAM graphics extraction from the
// address image. Validated product placement remains in src/data/.
import {
  BYTE_BITS,
  BYTE_SIGN,
  NIBBLE_BITS,
  NIBBLE_MASK,
  WORD_BITS,
} from '../src/constants/bits.mjs';
import { TILE_SIZE } from '../src/constants/ppu.mjs';
import {
  FONT,
  FONT_GLYPHS,
  FONT_HEIGHT,
  FONT_WIDTH,
  GLYPH_BYTES,
  INK,
  pixelAt,
} from '../src/data/font.mjs';
import { lzBits, lzDecode } from '../src/data/lz.mjs';
import {
  ATTRIBUTE_MASK,
  ENTRY_BYTES,
  GRAPHICS,
  GRAPHIC_RUNS,
  GRAPHIC_TABLE,
  hex2,
  hex4,
  label,
} from '../src/data/object-graphics.mjs';
import {
  BOX_BYTES,
  HEADER_BYTES,
  OBJECT_DATA,
  OBJECT_TABLE,
  OBJECT_TYPES,
  PART_BYTES,
  PART_GRAPHIC_MASK,
  signed,
} from '../src/data/object-types.mjs';
import { wordReader } from '../src/data/rom-bytes.mjs';
import { STREAM_BYTES, TILE_BANK, TILE_STREAMS, TILE_TABLE } from '../src/data/tiles.mjs';
import {
  BLOCK_BYTES,
  BLOCK_ROWS,
  TILESETS,
  TILESET_ATTRIBUTES,
  TILESET_BLOCKS,
  TILESET_DATA,
} from '../src/data/tilesets.mjs';
import {
  HEADER_PART_COUNT,
  ROW_DEPTH,
  TILESET_BANK_BASE,
  BOX_X_SIZE,
  BOX_Y,
  BOX_Y_SIZE,
  BOX_Z,
  BOX_Z_SIZE,
  HEADER_BOX_COUNT,
  HEADER_OFFSET,
  HEADER_OFFSET_2F,
  HEADER_OFFSET_FLIPPED,
  OBJECT_BANK_BASE,
  PART_COLUMN,
  PART_DEPTH,
  PART_FLIP,
  PART_ROW,
} from './original-layout-constants.mjs';
import { charactersToSheets } from './tile-sheets.mjs';
import { VmFault } from '../src/vm/memory.mjs';

export function readFont(read8) {
  const pixels = new Uint8Array(FONT_WIDTH * FONT_HEIGHT);
  for (let g = 0; g < FONT_GLYPHS; g++)
    for (let row = 0; row < TILE_SIZE; row++) {
      const v = read8(FONT + GLYPH_BYTES * g + row);
      for (let bit = 0; bit < TILE_SIZE; bit++)
        if (v & (BYTE_SIGN >> bit)) pixels[pixelAt(g, row, bit)] = INK;
    }
  return pixels;
}

export function readTiles(read8) {
  const bitsFor = lzBits((n) => read8(0x80a033 + n)),
    streams = [];
  for (let i = 0; i < TILE_STREAMS; i++) {
    const bank = TILE_BANK + (i >> BYTE_BITS),
      start =
        ((bank << WORD_BITS) |
          (read8(TILE_TABLE + 2 * i) | (read8(TILE_TABLE + 2 * i + 1) << BYTE_BITS))) +
        2;
    const found = lzDecode((n) => read8(start + n), STREAM_BYTES, bitsFor);
    streams.push({ start, ...found });
  }
  return streams;
}

export function readTilesets(read8) {
  const word = wordReader(read8);
  const tilesets = [];
  let next = TILESET_DATA;
  for (let n = 0; n < TILESETS; n++) {
    const blocks = TILESET_BANK_BASE | word(TILESET_BLOCKS + 2 * n),
      attributes = TILESET_BANK_BASE | word(TILESET_ATTRIBUTES + 2 * n);
    const count = (attributes - blocks) / BLOCK_BYTES;
    if (blocks !== next || !Number.isInteger(count) || count <= 0)
      throw new VmFault('tileset_layout_required', blocks);
    next = attributes + count;
    tilesets.push({
      blocks: Array.from({ length: count }, (_, b) => {
        const at = blocks + BLOCK_BYTES * b,
          w = (i) => hex4(word(at + 2 * i));
        return {
          attribute: read8(attributes + b),
          rows: Array.from({ length: BLOCK_ROWS }, (_, r) => `${w(r)} ${w(BLOCK_ROWS + r)}`),
        };
      }),
    });
  }
  if (next !== TILESET_BLOCKS) throw new VmFault('tileset_layout_required', next);
  return tilesets;
}

function readGraphic(read8, at) {
  const b0 = read8(at),
    b1 = read8(at + 1),
    rowDepth = !!(b1 & ROW_DEPTH);
  let y = at + 2;
  const rows = Array.from({ length: (b0 & NIBBLE_MASK) + 1 }, () =>
    Array.from({ length: (b0 >> NIBBLE_BITS) + 1 }, (_, c) => {
      const depth = !rowDepth || c === 0 ? hex2(read8(y++)) + '.' : '';
      const word = read8(y) | (read8(y + 1) << BYTE_BITS);
      y += 2;
      return depth + hex4(word);
    }).join(' '),
  );
  return {
    graphic: { attribute: b1 & ATTRIBUTE_MASK, depth: rowDepth ? 'row' : 'cell', rows },
    end: y,
  };
}
export function readObjectGraphics(read8) {
  const pointer = (n) =>
    read8(GRAPHIC_TABLE + ENTRY_BYTES * n) |
    (read8(GRAPHIC_TABLE + ENTRY_BYTES * n + 1) << BYTE_BITS) |
    (read8(GRAPHIC_TABLE + ENTRY_BYTES * n + 2) << WORD_BITS);
  const at = Array.from({ length: GRAPHICS }, (_, n) => pointer(n));
  const byAddress = new Map(at.map((cpu, n) => [cpu, n]));
  if (byAddress.size !== GRAPHICS) throw new VmFault('graphic_layout_required');
  const graphics = [],
    runs = GRAPHIC_RUNS.map(([start, end]) => {
      const order = [];
      let next = start;
      while (next < end) {
        const n = byAddress.get(next);
        if (n === undefined) throw new VmFault('graphic_layout_required', next);
        const { graphic, end: after } = readGraphic(read8, next);
        graphics[n] = graphic;
        order.push(n);
        next = after;
      }
      if (next !== end) throw new VmFault('graphic_layout_required', next);
      return { start: label(start), end: label(end), graphics: order };
    });
  if (runs.reduce((count, r) => count + r.graphics.length, 0) !== GRAPHICS)
    throw new VmFault('graphic_layout_required');
  return { graphics, runs };
}

export function readObjectTypes(read8) {
  const word = wordReader(read8);
  const types = [];
  let next = OBJECT_DATA;
  for (let n = 0; n < OBJECT_TYPES; n++) {
    const at = OBJECT_BANK_BASE | word(OBJECT_TABLE + 2 * n);
    if (at !== next) throw new VmFault('object_layout_required', at);
    const parts = Array.from({ length: read8(at + HEADER_PART_COUNT) }, (_, i) => {
      const p = at + HEADER_BYTES + PART_BYTES * i,
        w = word(p);
      return {
        graphic: w & PART_GRAPHIC_MASK,
        flip: !!(w & PART_FLIP),
        column: read8(p + PART_COLUMN),
        row: read8(p + PART_ROW),
        depth: read8(p + PART_DEPTH),
      };
    });
    const first = at + HEADER_BYTES + PART_BYTES * parts.length;
    const boxes = Array.from({ length: read8(at + HEADER_BOX_COUNT) }, (_, i) => {
      const b = first + BOX_BYTES * i;
      return {
        x: signed(read8(b)),
        x_size: read8(b + BOX_X_SIZE),
        y: signed(read8(b + BOX_Y)),
        y_size: read8(b + BOX_Y_SIZE),
        z: signed(read8(b + BOX_Z)),
        z_size: read8(b + BOX_Z_SIZE),
      };
    });
    types.push({
      offset: hex4(word(at + HEADER_OFFSET)),
      offset_flipped: hex4(word(at + HEADER_OFFSET_FLIPPED)),
      offset_2f: hex4(word(at + HEADER_OFFSET_2F)),
      parts,
      boxes,
    });
    next = first + BOX_BYTES * boxes.length;
  }
  if (next !== OBJECT_TABLE) throw new VmFault('object_layout_required', next);
  return types;
}

export function readVramTiles(read8, ranges) {
  const { tiles, sheets } = charactersToSheets(
    ranges.map(([cpu, length, format]) => ({
      format,
      bytes: Uint8Array.from({ length }, (_, n) => read8(cpu + n)),
    })),
  );
  return { ranges: ranges.map(([cpu, , format], i) => ({ cpu, format, tiles: tiles[i] })), sheets };
}
