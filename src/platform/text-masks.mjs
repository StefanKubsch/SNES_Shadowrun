// The text mask: the tiles the text drawing composes before they go to the text layer's
// characters, in the BG3 form of 2 bits per pixel (Book I PDF 207, A-12, the character
// layout figure; 8 VRAM words per tile): each tile row is a byte of plane 0, then a byte
// of plane 1, 16 bytes per tile. The drawing names rows (tile times 8 plus row) and
// pixel bytes (the leftmost pixel in bit 7); this module stores them as planes.
// Loaded mask bytes retain the printer's word-index arithmetic and exceptional reads.
import { tableByteWord } from '../data/named-tables.mjs';
import { WINDOW_BUFFER_FIELDS, windowBuffers } from './window-buffers.mjs';
import { indexedField } from '../state/named-fields.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
const WIDTH_MASK_BYTES = 16;
const maskWord = (mem, offset) => tableByteWord(mem, 'text_masks', offset);
export const offsetMask = (mem, offset) => maskWord(mem, (offset << 1) & WORD_MASK);
export const widthMask = (mem, width) =>
  maskWord(mem, WIDTH_MASK_BYTES + ((width << 1) & WORD_MASK));

const ROW_BYTES = 2,
  TILE_ROWS = 8,
  TILE_BYTES = TILE_ROWS * ROW_BYTES;
// The mask's bytes, cached per store; an index outside the mask stops the task.
const masks = new WeakMap();
function maskBytes(wram) {
  let bytes = masks.get(wram);
  if (!bytes) masks.set(wram, (bytes = []));
  return bytes;
}
function maskByte(wram, index) {
  const bytes = maskBytes(wram);
  return (bytes[index] ??= indexedField(wram, WINDOW_BUFFER_FIELDS, windowBuffers, 'mask', index));
}
const readByte = (wram, at) => maskByte(wram, at).get(),
  writeByte = (wram, at, value) => maskByte(wram, at).set(value);
function setRow(wram, at, plane0, plane1) {
  writeByte(wram, at, plane0);
  writeByte(wram, at + 1, plane1);
}

// The first tile's rows: the pixels in keep (a pixel byte) kept, the others cleared.
// With keepOnly the rows keep what they hold there (the cursor tile read back);
// otherwise the kept pixels are set.
export function maskFirstTile(wram, keep, keepOnly) {
  for (let at = (TILE_ROWS - 1) * ROW_BYTES; at >= 0; at -= ROW_BYTES)
    if (keepOnly) setRow(wram, at, readByte(wram, at) & keep, readByte(wram, at + 1) & keep);
    else setRow(wram, at, keep, keep);
}

// One glyph row at a mask row: the high byte of pixels joins the row's pixels, the low
// byte starts the same row of the next tile; drawn rows use colours 2 and 3 (plane 1
// set throughout).
export function drawMaskRow(wram, row, pixels) {
  const at = row * ROW_BYTES;
  writeByte(wram, TILE_BYTES + at, pixels & BYTE_MASK);
  writeByte(wram, at, (pixels >>> BYTE_BITS) | readByte(wram, at));
  writeByte(wram, at + 1, BYTE_MASK);
  writeByte(wram, TILE_BYTES + at + 1, BYTE_MASK);
}

// 81:AEC8: close the partly drawn tile that ends before row end: the pixels from offset
// on set in its eight rows (the mask word from the loaded table).
export function closeMaskTile(mem, end, offset) {
  const word = offsetMask(mem, offset);
  for (let n = 1, at = end * ROW_BYTES; n <= TILE_ROWS; n++) {
    const y = at - n * ROW_BYTES;
    setRow(
      mem.wram,
      y,
      readByte(mem.wram, y) | (word & BYTE_MASK),
      readByte(mem.wram, y + 1) | (word >>> BYTE_BITS),
    );
  }
}

// The mask rows before row end go to the text tiles with the next buffer upload.
export function setMaskUpload(state, end) {
  state.uploadBytes = end * ROW_BYTES;
}
