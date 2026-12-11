// Indexed BMP output for asset extraction; product loading only needs readBmp.
const BMP_SIGNATURE = [0x42, 0x4d],
  BMP_FILE_HEADER_BYTES = 14,
  BMP_INFO_HEADER_BYTES = 40,
  BMP_FILE_SIZE = 2,
  BMP_PIXEL_OFFSET = 10,
  BMP_INFO_SIZE = 14,
  BMP_WIDTH = 18,
  BMP_HEIGHT = 22,
  BMP_PLANES = 26,
  BMP_BITS_PER_PIXEL = 28,
  BMP_IMAGE_SIZE = 34,
  BMP_COLOURS_USED = 46,
  BMP_COLOURS = 256,
  BMP_PALETTE_ENTRY_BYTES = 4,
  BMP_COLOUR_BYTES = 3,
  INDEXED_BITS = 8,
  // Grey palette for the 16 pixel values, 17 steps each (15 * 17 = 255).
  GREY_LEVELS = 16,
  GREY_STEP = 17;

// Indexed BMP with 8 bits, 256 palette colours (grey 0-15 in 17 steps each), rows from the bottom.
export function writeBmp(pixels, width, height) {
  const paletteStart = BMP_FILE_HEADER_BYTES + BMP_INFO_HEADER_BYTES,
    offset = paletteStart + BMP_COLOURS * BMP_PALETTE_ENTRY_BYTES,
    bytes = new Uint8Array(offset + width * height),
    view = new DataView(bytes.buffer);
  bytes.set(BMP_SIGNATURE);
  view.setUint32(BMP_FILE_SIZE, bytes.length, true);
  view.setUint32(BMP_PIXEL_OFFSET, offset, true);
  view.setUint32(BMP_INFO_SIZE, BMP_INFO_HEADER_BYTES, true);
  view.setInt32(BMP_WIDTH, width, true);
  view.setInt32(BMP_HEIGHT, height, true);
  view.setUint16(BMP_PLANES, 1, true);
  view.setUint16(BMP_BITS_PER_PIXEL, INDEXED_BITS, true);
  view.setUint32(BMP_IMAGE_SIZE, width * height, true);
  view.setUint32(BMP_COLOURS_USED, BMP_COLOURS, true);
  for (let i = 0; i < GREY_LEVELS; i++) {
    const entry = paletteStart + i * BMP_PALETTE_ENTRY_BYTES;
    bytes.fill(i * GREY_STEP, entry, entry + BMP_COLOUR_BYTES);
  }
  for (let y = 0; y < height; y++)
    bytes.set(pixels.subarray(y * width, (y + 1) * width), offset + (height - 1 - y) * width);
  return bytes;
}
