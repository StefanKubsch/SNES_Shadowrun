// Editable room tiles: each indexed-sheet entry contains four 8x8, four-plane
// tiles (128 output bytes). Compatibility placement retains source identifiers
// and token decomposition; ROM-FREE.md documents the original table layout.
import { VmFault } from '../vm/memory.mjs';
import { lzEncode } from './lz.mjs';
import { BYTE_MASK, BYTE_BITS, HEX_RADIX, WORD_BITS } from '../constants/bits.mjs';
import { TILE_SIZE } from '../constants/ppu.mjs';

export const TILE_TABLE = 0x8da41f,
  TILE_STREAMS = 1536,
  TILE_BANK = 0x82,
  STREAM_BYTES = 128;
export const SHEET = 256,
  PER_ROW = 32;
// A stream holds four 4-bit tiles of 32 bytes; plane p of row y is byte p * 8 + y.
export const TILES_PER_STREAM = 4,
  TILE_PLANES = 4,
  TILE_BYTES = 32,
  LEFT_PIXEL_BIT = TILE_SIZE - 1;
const PIXEL_MAX = (1 << TILE_PLANES) - 1;
export const tileOrigin = (stream, t) => {
  const n = (stream & BYTE_MASK) * TILES_PER_STREAM + t;
  return [(n % PER_ROW) * TILE_SIZE, Math.floor(n / PER_ROW) * TILE_SIZE];
};

// Pixels of the four tiles of a stream back to its 128 bytes.
export function sheetToStream(pixels, stream) {
  const data = new Uint8Array(STREAM_BYTES);
  for (let t = 0; t < TILES_PER_STREAM; t++) {
    const [x0, y0] = tileOrigin(stream, t);
    for (let y = 0; y < TILE_SIZE; y++)
      for (let x = 0; x < TILE_SIZE; x++) {
        const v = pixels[(y0 + y) * SHEET + x0 + x];
        if (v > PIXEL_MAX) throw new VmFault('tile_pixel_range_required');
        for (let p = 0; p < TILE_PLANES; p++)
          data[t * TILE_BYTES + p * TILE_SIZE + y] |= ((v >> p) & 1) << (LEFT_PIXEL_BIT - x);
      }
  }
  return data;
}

// Windows BMP: file header (14 bytes, "BM", file size at 2, pixel offset at 10),
// BITMAPINFOHEADER (40 bytes: width 18, height 22, planes 26, bits per pixel 28,
// compression 30, image size 34, colours used 46), then the palette (four bytes
// B, G, R, 0 per colour) and the rows, each padded to four bytes.
const BMP_SIGNATURE = [0x42, 0x4d],
  BMP_PIXEL_OFFSET = 10,
  BMP_WIDTH = 18,
  BMP_HEIGHT = 22,
  BMP_BITS_PER_PIXEL = 28,
  BMP_COMPRESSION = 30,
  BMP_ROW_ALIGN = 4,
  INDEXED_BITS = 8;

export function readBmp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes[0] !== BMP_SIGNATURE[0] ||
    bytes[1] !== BMP_SIGNATURE[1] ||
    view.getUint16(BMP_BITS_PER_PIXEL, true) !== INDEXED_BITS ||
    view.getUint32(BMP_COMPRESSION, true) !== 0
  )
    throw new VmFault('tile_bmp_format_required');
  const offset = view.getUint32(BMP_PIXEL_OFFSET, true),
    width = view.getInt32(BMP_WIDTH, true),
    rows = view.getInt32(BMP_HEIGHT, true),
    height = Math.abs(rows),
    stride = (width + BMP_ROW_ALIGN - 1) & ~(BMP_ROW_ALIGN - 1);
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    pixels.set(
      bytes.subarray(
        offset + (rows > 0 ? height - 1 - y : y) * stride,
        offset + (rows > 0 ? height - 1 - y : y) * stride + width,
      ),
      y * width,
    );
  return { width, height, pixels };
}

// Places the streams from sheets and decompositions into the source bytes
// (src/data/source-bytes.mjs); each stream stays in its bank and may not overlap another
// source. tools/image-streams.mjs writes the pointer table TILE_TABLE for tools.
export function placeTiles(sources, { streams }, sheets, bitsFor) {
  if (streams.length !== TILE_STREAMS) throw new VmFault('tile_streams_required');
  streams.forEach(({ address, tokens }, i) => {
    const start = parseInt(address.replace(':', ''), HEX_RADIX);
    if (start >>> WORD_BITS !== TILE_BANK + (i >> BYTE_BITS))
      throw new VmFault('tile_layout_changed', start);
    const parse = tokens.split(' ').map((t) => t.split(':').map(Number));
    const bytes = lzEncode(sheetToStream(sheets[i >> BYTE_BITS], i), parse, bitsFor);
    sources.place(start, bytes, 'tile_layout_changed');
  });
}
