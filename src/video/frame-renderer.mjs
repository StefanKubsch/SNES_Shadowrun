// The picture renderer (docs/FRAME-DESCRIPTION.md): it draws one frame from a frame
// description and knows no PPU registers. The picture state of the platform layer
// (src/video/picture-video.mjs) builds the description.
//
// A frame description is either BLANK_FRAME (forced blank or brightness 0) or:
//   brightness   1-15
//   main, sub    layer bits of the main and the sub screen (bit n: source n below)
//   mainWindows, subWindows  layer bits masked by their window areas
//   windowAreas  per source 0-4 and the colour window 5: { edge, invert }, where
//                edge is the first index (0 or 2) of an edge pair, or -1 without
//   edges        the four window edges (x of window 1 left/right, window 2 left/right)
//   clip         where the main screen is black: CLIP_NEVER/OUTSIDE/INSIDE/ALWAYS
//                of the colour window
//   math         null, or colour math { layers, half, subtract, region, sub, fixed }:
//                source bits, halving, subtraction, MATH_ALWAYS/INSIDE/OUTSIDE of the
//                colour window, whether the sub screen is the operand, the fixed colour
//   palette      256 colours (15-bit BGR); 0 is the backdrop, 128-255 the OBJ palettes
//   vram         character and map memory (bytes)
//   layers       BG layers in drawing order: { layer, base, across, width, height,
//                chars, bpp, large, h, v, low, high }: map byte address, screens
//                across, map size in pixels, character byte address, bits per pixel,
//                16x16 cells, scroll offsets and the composition levels of tile
//                priority 0 and 1
//   objects      { base, gap, sprites }: OBJ character byte address, the gap to the
//                second name table, and sprites in OBJ number order with
//                { x, y, size, name, vFlip, hFlip, priority, palette, table }
//   rows         null, or per output row null or a list of changes applied before
//                the row: ['edge', index, x], ['main', bits],
//                ['map', layer, base, across, width, height], ['scroll', layer, axis, offset]
// Composition follows Book I chapter 27.
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import {
  COLOUR_COMPONENTS,
  COLOUR_COMPONENT_BITS,
  COLOUR_COMPONENT_MASK,
  MAX_BRIGHTNESS,
  OPAQUE,
  RGBA_BYTES,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SCREEN_MAP_BYTES,
  TILE_SIZE,
} from '../constants/ppu.mjs';

export const BLANK_FRAME = Object.freeze({ blank: true });

// Composition sources and layer bits: BG1-BG4 0-3, OBJ 4, backdrop or colour window 5.
const BACKDROP = 5;
export const OBJ_LAYER = 4,
  COLOUR_WINDOW = 5,
  WINDOW_AREAS = 6;
const OBJ_LAYER_BIT = 1 << OBJ_LAYER;
// Where the main screen is black, and where colour math applies, relative to the
// colour window.
const CLIP_ALWAYS = 3;
export const CLIP_NEVER = 0,
  CLIP_OUTSIDE = 1,
  CLIP_INSIDE = 2;
// Colour math selects (0 is always).
export const MATH_INSIDE = 1,
  MATH_OUTSIDE = 2;
// Window areas without a window.
export const NO_WINDOW = Object.freeze({ edge: -1, invert: false });

// RGBA output: byte offset of the alpha channel inside a pixel; one pixel is also one
// 32-bit word, whose byte n is at shift 8 n in little-endian order (else 8 (3 - n)).
const ALPHA = 3,
  BYTE_SHIFT = new Uint8Array(Uint32Array.of(1).buffer)[0] ? [0, 8, 16, 24] : [24, 16, 8, 0];
// 5-bit colour component to 8-bit output: shift up, then repeat the top bits.
const COMPONENT_LEVELS = 1 << COLOUR_COMPONENT_BITS,
  COMPONENT_TO_BYTE_SHIFT = BYTE_BITS - COLOUR_COMPONENT_BITS,
  COMPONENT_REPEAT_SHIFT = 2 * COLOUR_COMPONENT_BITS - BYTE_BITS;
// Screen maps: 32 x 32 two-byte entries per 2 KiB screen.
const MAP_ROW_BYTES = 64,
  MAP_TILES_SHIFT = 5,
  MAP_TILE_MASK = 31;
// Characters: 8 x 8 pixels; map cells select 8x8 or 16x16.
const TILE_SHIFT = 3,
  TILE_PIXEL_MASK = 7,
  TILE_LAST_PIXEL = 7,
  BPP_4 = 4,
  PLANE_PAIR_STRIDE = 16;
// A 16x16 map cell names four 8x8 characters, N/N+1 above N+16/N+17.
const LARGE_TILE_SCALE = 2,
  TILE_NAME_ROW_STEP = 16;
// Screen map entry: bit 15 vertical flip, 14 horizontal flip, 13 priority,
// bits 10-12 palette, bits 0-9 character number.
const TILE_V_FLIP = 0x8000,
  TILE_H_FLIP = 0x4000,
  TILE_PRIORITY_SHIFT = 13,
  TILE_PALETTE_SHIFT = 10,
  TILE_PALETTE_MASK = 7,
  TILE_NAME_MASK = 0x3ff;
// OBJ characters: 16 names per row of the 16 x 16 name table, 32 bytes per 4bpp tile.
const OBJ_NAME_ROW_MASK = 0xf0,
  OBJ_NAMES_PER_ROW = 16,
  OBJ_NAME_COLUMN_MASK = 0x0f,
  OBJ_TILE_BYTES = 32;
// OBJ X is nine bits wide; -256 is the X of a wrapped OBJ.
const OBJ_X_HIGH = 256;
// OBJ palettes are colours 128-255, 16 per palette; palettes 4-7 take part in
// colour math.
const OBJ_PALETTE_BASE = 128,
  OBJ_PALETTE_COLOURS = 16,
  OBJ_MATH_PALETTE_FIRST = 4;
// Per line: 32 OBJ in range (33's range over), 34 8x8 tiles (35's time over).
const OBJ_RANGE_LIMIT = 32,
  OBJ_TILE_LIMIT = 34;
// Composition levels of OBJ priority 0-3 (front is higher).
const OBJ_LEVELS = [2, 4, 7, 10];

// A row holds one colour index per four-bit nibble.
const NIBBLE_BITS = 4,
  NIBBLE_MASK = 0xf;
// A plane byte's bits spread to bit 0 of eight nibbles, the left pixel (bit 7) lowest.
const SPREAD = Uint32Array.from({ length: 1 << BYTE_BITS }, (_, byte) => {
  let nibbles = 0;
  for (let x = 0; x < TILE_SIZE; x++)
    nibbles |= ((byte >>> (TILE_LAST_PIXEL - x)) & 1) << (x * NIBBLE_BITS);
  return nibbles;
});
// The colour indices of one character row, pixel x in nibble x: plane pairs interleave
// per row, the second pair of 4bpp follows 16 bytes later.
const rowIndices = (vram, start, bpp) =>
  SPREAD[vram[start & WORD_MASK]] |
  (SPREAD[vram[(start + 1) & WORD_MASK]] << 1) |
  (bpp === BPP_4
    ? (SPREAD[vram[(start + PLANE_PAIR_STRIDE) & WORD_MASK]] << 2) |
      (SPREAD[vram[(start + PLANE_PAIR_STRIDE + 1) & WORD_MASK]] << 3)
    : 0);
// The eight nibbles of a row in reverse order: the row of a horizontally flipped tile.
const NIBBLE_PAIRS = 0x0f0f0f0f,
  BYTE_PAIRS = 0x00ff00ff;
const reverseNibbles = (n) => {
  n = ((n >>> NIBBLE_BITS) & NIBBLE_PAIRS) | ((n & NIBBLE_PAIRS) << NIBBLE_BITS);
  n = ((n >>> BYTE_BITS) & BYTE_PAIRS) | ((n & BYTE_PAIRS) << BYTE_BITS);
  return (n >>> WORD_BITS) | (n << WORD_BITS);
};

// Up to two visible x spans of a window area: from, to, from, to.
const SPAN_ENDS = 4;
// A composed pixel is one word: composition level (0 for clear and the backdrop),
// source (0-3 BG, 4 OBJ, 5 backdrop) and palette index (the backdrop's is 0).
const LEVEL_SHIFT = 20,
  SOURCE_SHIFT = 16,
  SOURCE_MASK = 0xf,
  PALETTE_COLOURS = 256;
// Working buffers, reused by every frame (rendering is synchronous): output word
// tables, a line buffer for the row's front OBJ pixels (0 when clear), the OBJ
// palettes and the composed screens.
const rowBuffers = (Type, count) => Array.from({ length: count }, () => new Type(SCREEN_WIDTH));
const shade = new Uint8Array(COMPONENT_LEVELS),
  redGreen = new Uint32Array(COMPONENT_LEVELS * COMPONENT_LEVELS),
  blue = new Uint32Array(COMPONENT_LEVELS),
  paletteWords = new Uint32Array(PALETTE_COLOURS),
  [objLine, mainFront, subFront] = rowBuffers(Int32Array, 3),
  objPalette = new Uint8Array(SCREEN_WIDTH),
  range = [],
  spans = new Int16Array(SPAN_ENDS),
  lineCount = new Uint8Array(SCREEN_HEIGHT),
  lineSprites = new Uint8Array(SCREEN_HEIGHT * OBJ_RANGE_LIMIT),
  loadedTiles = new Uint8Array(OBJ_RANGE_LIMIT),
  firstTileX = new Int16Array(OBJ_RANGE_LIMIT),
  // Colour math results by halving and both components (see renderFrame).
  MATH_HALF_SHIFT = 2 * COLOUR_COMPONENT_BITS,
  mathOut = new Uint8Array(2 << MATH_HALF_SHIFT);

// Performance: each output row decodes every enabled BG layer straight over the
// visible spans of its screens, one character row per 8 pixels; each pixel is one word
// (level, source and palette index). Rows without clipping and colour math take their
// output words from a palette table.
// Nothing is allocated per pixel; a given pixel buffer is drawn over completely. Row
// helpers are module functions: per-frame closures deoptimized the frame loop (2026-12-18).

let described, vram, edges, main, useSub, byLayer, sources, objFrom, objTo; // The frame drawn.
const BACKDROP_WORD = BACKDROP << SOURCE_SHIFT;

// The output word of a 15-bit colour at the frame's brightness: redGreen by its low ten
// bits (with alpha), blue by its top five.
const output = (rgb) =>
  redGreen[rgb & (redGreen.length - 1)] |
  blue[(rgb >>> (2 * COLOUR_COMPONENT_BITS)) & COLOUR_COMPONENT_MASK];
const word = (at) => vram[at & WORD_MASK] | (vram[(at + 1) & WORD_MASK] << BYTE_BITS);

// The x spans [from, to) that a source's window area (5: colour window) leaves
// visible, as two pairs.
function open(layer, windowed) {
  const area = described.windowAreas[layer],
    from = edges[area.edge],
    to = edges[area.edge + 1] + 1;
  spans.fill(0);
  if (!windowed || area.edge < 0) spans[1] = SCREEN_WIDTH;
  else if (area.invert) {
    spans[0] = from;
    spans[1] = to;
  } else if (from >= to) spans[1] = SCREEN_WIDTH;
  else {
    spans[1] = from;
    spans[2] = to;
    spans[SPAN_ENDS - 1] = SCREEN_WIDTH;
  }
  return spans;
}
// Decodes the x span [from, to) of one output row of a BG layer over a screen row,
// one character column (up to 8 pixels; map widths are whole columns) at a time: a
// pixel is taken where it is strictly in front.
function decodeRow(l, y, target, from, to) {
  const { bpp, h, tileShift, tilePixelMask, large, chars } = l,
    widthMask = l.width - 1,
    // BG lines are 1..224 against OBJ lines 0..223.
    sy = (y + 1 + l.v) & (l.height - 1),
    ty = sy >>> tileShift,
    rowBase =
      l.base +
      (ty >>> MAP_TILES_SHIFT) * l.across * SCREEN_MAP_BYTES +
      (ty & MAP_TILE_MASK) * MAP_ROW_BYTES;
  for (let x = from; x < to;) {
    const sx = (x + h) & widthMask,
      mapX = sx >>> tileShift,
      tile = word(
        rowBase + (mapX >>> MAP_TILES_SHIFT) * SCREEN_MAP_BYTES + (mapX & MAP_TILE_MASK) * 2,
      ),
      py = tile & TILE_V_FLIP ? tilePixelMask - (sy & tilePixelMask) : sy & tilePixelMask,
      flip = tile & TILE_H_FLIP,
      right = large ? ((sx >>> TILE_SHIFT) & 1) ^ Number(!!flip) : 0,
      name =
        ((tile & TILE_NAME_MASK) + right + (py >>> TILE_SHIFT) * TILE_NAME_ROW_STEP) &
        TILE_NAME_MASK,
      start = chars + name * bpp * TILE_SIZE + (py & TILE_PIXEL_MASK) * 2,
      levelBits = (tile >>> TILE_PRIORITY_SHIFT) & 1 ? l.high : l.low,
      colorBase = ((tile >>> TILE_PALETTE_SHIFT) & TILE_PALETTE_MASK) * (1 << bpp),
      row = rowIndices(vram, start, bpp),
      end = Math.min(x + TILE_SIZE - (sx & TILE_PIXEL_MASK), to),
      level = levelBits >>> LEVEL_SHIFT;
    for (
      let i = (flip ? reverseNibbles(row) : row) >>> ((sx & TILE_PIXEL_MASK) * NIBBLE_BITS);
      // A clear rest of the character row leaves the target unchanged.
      i && x < end;
      x++, i >>>= NIBBLE_BITS
    ) {
      const index = i & NIBBLE_MASK;
      if (index && level > target[x] >>> LEVEL_SHIFT) target[x] = levelBits | (colorBase + index);
    }
    x = end;
  }
}
function applyRow(changes) {
  for (const change of changes) {
    const [kind] = change;
    if (kind === 'edge') edges[change[1]] = change[2];
    else if (kind === 'main') main = change[1];
    else if (kind === 'map') {
      const l = byLayer.get(change[1]);
      [, , l.base, l.across, l.width, l.height] = change;
    } else {
      const [, layer, vertical, offset] = change,
        l = byLayer.get(layer);
      l[vertical ? 'v' : 'h'] = offset;
    }
  }
}
// Draws a layer's row over the visible spans of a screen: a BG layer is decoded
// there, the OBJ row composed (a pixel must be strictly in front).
function draw(l, y, front, visible) {
  for (let s = 0; s < SPAN_ENDS; s += 2)
    if (l) {
      if (visible[s] < visible[s + 1]) decodeRow(l, y, front, visible[s], visible[s + 1]);
    } else
      for (let x = Math.max(visible[s], objFrom); x < Math.min(visible[s + 1], objTo); x++)
        if (objLine[x] >>> LEVEL_SHIFT > front[x] >>> LEVEL_SHIFT) front[x] = objLine[x];
}
// The screens of the current row with their window masks: the front pixel at each x.
// Layers are taken in drawing order; the front OBJ (smallest number) alone is
// compared with the BG priority.
function screens(y) {
  const subOn = useSub ? described.sub : 0;
  mainFront.fill(BACKDROP_WORD);
  if (useSub) subFront.fill(BACKDROP_WORD);
  for (const l of sources) {
    const layer = l ? l.layer : OBJ_LAYER,
      bit = 1 << layer;
    if (main & bit) draw(l, y, mainFront, open(layer, described.mainWindows & bit));
    if (subOn & bit) draw(l, y, subFront, open(layer, described.subWindows & bit));
  }
}
// 33's range over per output row, sorted once per frame: the numbers of the 32 in-range
// OBJ with the smallest numbers, in number order.
function binSprites(sprites) {
  lineCount.fill(0);
  for (let n = 0; n < sprites.length; n++) {
    const s = sprites[n];
    if (s.x + s.size <= 0 && s.x !== -OBJ_X_HIGH) continue;
    for (let dy = 0; dy < s.size; dy++) {
      const y = (s.y + dy) & BYTE_MASK;
      if (y < SCREEN_HEIGHT && lineCount[y] < OBJ_RANGE_LIMIT)
        lineSprites[y * OBJ_RANGE_LIMIT + lineCount[y]++] = n;
    }
  }
}
function objectRow(y, objects) {
  const { sprites, base, gap } = objects;
  if (objTo) objLine.fill(0, objFrom, objTo);
  objFrom = SCREEN_WIDTH;
  objTo = 0;
  range.length = 0;
  for (let k = 0; k < lineCount[y]; k++) range.push(sprites[lineSprites[y * OBJ_RANGE_LIMIT + k]]);
  if (!range.length) return;
  // 35's time over: at most 34 on-screen 8x8 tiles, taken from the largest OBJ
  // number down. A partly loaded OBJ keeps its leftmost on-screen tiles, in
  // screen order whatever the H flip (docs/PPU-ROOM.md).
  let tiles = 0;
  for (let i = range.length - 1; i >= 0; i--) {
    const s = range[i];
    let count = 0;
    firstTileX[i] = s.size;
    for (let tileX = 0; tileX < s.size; tileX += TILE_SIZE)
      if (s.x + tileX > -TILE_SIZE && s.x + tileX < SCREEN_WIDTH) {
        if (!count) firstTileX[i] = tileX;
        count++;
      }
    loadedTiles[i] = Math.min(count, OBJ_TILE_LIMIT - tiles);
    tiles += loadedTiles[i];
  }
  for (let i = 0; i < range.length; i++) {
    const s = range[i];
    if (!loadedTiles[i]) continue;
    // On-screen tiles are contiguous; those from firstTileX on are loaded.
    // The sprite's row: its name table row and character row start.
    const loadedEnd = firstTileX[i] + loadedTiles[i] * TILE_SIZE,
      dy = (y - s.y) & BYTE_MASK,
      py = s.vFlip ? s.size - 1 - dy : dy,
      nameRow = (s.name & OBJ_NAME_ROW_MASK) + (py >>> TILE_SHIFT) * OBJ_NAMES_PER_ROW,
      rowStart = base + (s.table ? gap : 0) + (py & TILE_PIXEL_MASK) * 2;
    // A character row is decoded once for its eight pixels.
    let column = -1,
      indices = 0;
    for (let dx = 0; dx < Math.min(s.size, loadedEnd); dx++) {
      const sx = s.x + dx;
      if (sx < 0 || sx >= SCREEN_WIDTH || objLine[sx]) continue;
      const px = s.hFlip ? s.size - 1 - dx : dx;
      if (px >>> TILE_SHIFT !== column) {
        column = px >>> TILE_SHIFT;
        const tile = (nameRow + ((s.name + column) & OBJ_NAME_COLUMN_MASK)) & BYTE_MASK;
        indices = rowIndices(vram, rowStart + tile * OBJ_TILE_BYTES, BPP_4);
      }
      const index = (indices >>> ((px & TILE_PIXEL_MASK) * NIBBLE_BITS)) & NIBBLE_MASK;
      if (!index) continue;
      objLine[sx] =
        (OBJ_LEVELS[s.priority] << LEVEL_SHIFT) |
        (OBJ_LAYER << SOURCE_SHIFT) |
        (OBJ_PALETTE_BASE + s.palette * OBJ_PALETTE_COLOURS + index);
      objPalette[sx] = s.palette;
      objFrom = Math.min(objFrom, sx);
      objTo = Math.max(objTo, sx + 1);
    }
  }
}
// One output row with clipping and colour math relative to the colour window.
function mixedRow(words, out, clip, math, palette) {
  const colour = open(COLOUR_WINDOW, true);
  for (let x = 0; x < SCREEN_WIDTH; x++) {
    const source = (mainFront[x] >>> SOURCE_SHIFT) & SOURCE_MASK,
      inside = !(x >= colour[0] && x < colour[1]) && !(x >= colour[2] && x < colour[3]), // magic-number-ok: second span end
      clipped =
        clip === CLIP_ALWAYS ||
        (clip === CLIP_OUTSIDE && !inside) ||
        (clip === CLIP_INSIDE && inside),
      // The backdrop's bit is 1 << BACKDROP; OBJ palettes 0-3 take no part.
      bit =
        source !== OBJ_LAYER
          ? 1 << source
          : objPalette[x] >= OBJ_MATH_PALETTE_FIRST
            ? OBJ_LAYER_BIT
            : 0;
    let rgb = clipped ? 0 : palette[mainFront[x] & BYTE_MASK];
    if (
      math?.layers & bit &&
      !(math.region === MATH_INSIDE && !inside) &&
      !(math.region === MATH_OUTSIDE && inside)
    ) {
      let other = math.fixed,
        half = math.half ? 1 << MATH_HALF_SHIFT : 0,
        mixed = 0;
      if (useSub) {
        if (((subFront[x] >>> SOURCE_SHIFT) & SOURCE_MASK) === BACKDROP) half = 0;
        else other = palette[subFront[x] & BYTE_MASK];
      }
      for (let c = 0; c < COLOUR_COMPONENTS * COLOUR_COMPONENT_BITS; c += COLOUR_COMPONENT_BITS)
        mixed |=
          mathOut[
            half |
              (((rgb >>> c) & COLOUR_COMPONENT_MASK) << COLOUR_COMPONENT_BITS) |
              ((other >>> c) & COLOUR_COMPONENT_MASK)
          ] << c;
      rgb = mixed;
    }
    words[out + x] = output(rgb);
  }
}

export function renderFrame(
  d,
  pixels = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * RGBA_BYTES),
) {
  const words = new Uint32Array(pixels.buffer);
  if (d.blank) return words.fill(OPAQUE << BYTE_SHIFT[ALPHA]) && pixels;
  for (let c = 0; c < COMPONENT_LEVELS; c++) {
    const v = ((c * d.brightness) / MAX_BRIGHTNESS) | 0;
    shade[c] = (v << COMPONENT_TO_BYTE_SHIFT) | (v >>> COMPONENT_REPEAT_SHIFT);
    blue[c] = shade[c] << BYTE_SHIFT[2];
  }
  for (let rg = 0; rg < redGreen.length; rg++)
    redGreen[rg] =
      (shade[rg & COLOUR_COMPONENT_MASK] << BYTE_SHIFT[0]) |
      (shade[rg >>> COLOUR_COMPONENT_BITS] << BYTE_SHIFT[1]) |
      (OPAQUE << BYTE_SHIFT[ALPHA]);
  const { clip, math, palette, rows } = d;
  for (let i = 0; i < PALETTE_COLOURS; i++) paletteWords[i] = output(palette[i]);
  const mathOn = math !== null,
    // Row changes update a copy; the description stays unchanged.
    layers = d.layers.map((l) => ({
      ...l,
      tileShift: TILE_SHIFT + Number(l.large),
      tilePixelMask: TILE_SIZE * (l.large ? LARGE_TILE_SCALE : 1) - 1,
      low: (l.low << LEVEL_SHIFT) | (l.layer << SOURCE_SHIFT),
      high: (l.high << LEVEL_SHIFT) | (l.layer << SOURCE_SHIFT),
    }));
  described = d;
  ({ vram, main } = d);
  edges = Int16Array.from(d.edges);
  useSub = mathOn && math.sub;
  byLayer = new Map(layers.map((l) => [l.layer, l]));
  sources = [...layers, null];
  objLine.fill(0); // Without sprites none of the frame before remains.
  objFrom = objTo = 0;
  binSprites(d.objects.sprites);
  // Colour math per component: mathOut[half << 10 | a << 5 | b], clamped to 0-31.
  if (mathOn)
    for (let n = 0; n < mathOut.length; n++) {
      const a = (n >>> COLOUR_COMPONENT_BITS) & COLOUR_COMPONENT_MASK,
        b = n & COLOUR_COMPONENT_MASK;
      let v = math.subtract ? a - b : a + b;
      if (n >>> MATH_HALF_SHIFT) v >>= 1;
      mathOut[n] = Math.max(0, Math.min(COLOUR_COMPONENT_MASK, v));
    }
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    const changes = rows?.[y];
    if (changes) applyRow(changes);
    if (d.objects.sprites.length) objectRow(y, d.objects);
    screens(y);
    const out = y * SCREEN_WIDTH;
    // Without clipping and colour math a pixel is its front colour.
    if (clip === CLIP_NEVER && !mathOn)
      for (let x = 0; x < SCREEN_WIDTH; x++)
        words[out + x] = paletteWords[mainFront[x] & BYTE_MASK];
    else mixedRow(words, out, clip, math, palette);
  }
  return pixels;
}
