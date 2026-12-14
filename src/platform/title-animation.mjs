// Title animation graphics: four frames map to ten 128-byte upload stripes.
// Frame progression and restart decisions stay in frontend/start-menu.mjs.
import { menuBuffer } from './start-menu-buffers.mjs';
import { unpack } from '../system/unpack.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
const FRAME_COLUMN_MASK = 7,
  FRAME_ROW_MASK = 0xf8,
  SMALL_ANIMATIONS = 2,
  LARGE_STRIPES = 4,
  LARGE_STRIPE_STEP = 0x400,
  SHEET_FRAME_OFFSET = 24,
  LARGE_FRAME_STREAM = 0x87d71a,
  SMALL_FRAME_STREAM = 0x84f9e8,
  WRAM_HIGH_BANK = 0x7f,
  LARGE_FRAME_GRAPHICS = 0x0018,
  SMALL_FRAME_GRAPHICS = 0x8018;
const swap = (value) => ((value << BYTE_BITS) | (value >>> BYTE_BITS)) & WORD_MASK;
export function loadTitleAnimationGraphics(mem) {
  unpack(mem, LARGE_FRAME_STREAM, WRAM_HIGH_BANK, LARGE_FRAME_GRAPHICS);
  unpack(mem, SMALL_FRAME_STREAM, WRAM_HIGH_BANK, SMALL_FRAME_GRAPHICS);
}
// The graphics source of an animation frame in bank 7F (81:E684 small, 81:E699 large).
const frameSource = (frame, large) => {
  const column = swap(frame & FRAME_COLUMN_MASK) >>> 1,
    row = swap(frame & FRAME_ROW_MASK);
  return (
    (((large ? (row << 1) & WORD_MASK : row >>> 1) | column) +
      (large ? LARGE_FRAME_GRAPHICS : SMALL_FRAME_GRAPHICS)) &
    WORD_MASK
  );
};
// The ten stripe sources of the four animations.
export function setTitleAnimationStripes(mem, frames) {
  const stripes = menuBuffer(mem, 'stripes');
  stripes.setWord(0, frameSource(frames.frame(0).value, false));
  stripes.setWord(2, frameSource((frames.frame(2).value + SHEET_FRAME_OFFSET) & WORD_MASK, false));
  let at = SMALL_ANIMATIONS * 2;
  for (let n = 0; n < 2; n++) {
    const frame =
      (frames.frame((SMALL_ANIMATIONS + n) * 2).value + n * SHEET_FRAME_OFFSET) & WORD_MASK;
    let source = frameSource(frame, true),
      carry = 0;
    stripes.setWord(at, source);
    at += 2;
    for (let stripe = 1; stripe < LARGE_STRIPES; stripe++) {
      const total = source + LARGE_STRIPE_STEP + carry;
      source = total & WORD_MASK;
      carry = total >>> WORD_BITS;
      stripes.setWord(at, source);
      at += 2;
    }
  }
}
