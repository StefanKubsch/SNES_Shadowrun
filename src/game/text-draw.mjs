// Draw the named text buffer with named window, composition and mask state.
// The uploads and their waits are src/game/text-uploads.mjs.
// The running index intentionally survives empty line breaks, retaining their alias.
import { textDrawingState } from '../state/text-drawing.mjs';
import { glyphRow, glyphWidth, glyphWidthWord } from '../content/font.mjs';
import {
  closeMaskTile,
  drawMaskRow,
  maskFirstTile,
  setMaskUpload,
  widthMask,
} from '../platform/text-masks.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { requestTextUpload } from './text-uploads.mjs';
import { wordQuotient, wordRemainder } from '../system/word-division.mjs';
import { BYTE_BITS, BYTE_MASK, BYTE_SIGN, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const BORDER_COLUMNS = 2,
  RESERVED_ROWS = 4,
  TILE_PIXELS = 8,
  PIXEL_MASK = 7,
  PIXEL_SHIFT = 3,
  // Mask rows per tile; a half tile counts as a whole one when the cursor moves.
  TILE_ROWS = 8,
  TILE_ROW_SHIFT = 3,
  HALF_TILE_SHIFT = 2,
  MASK_LOOP_END = 0xfffe,
  EMPTY_WORD_WIDTH = 5,
  GLYPH_LAST_ROW = 7,
  ROW_SHIFT_BOUNDARY = 5,
  // A glyph index whose underline row is not drawn.
  UNDERLINE_SKIP = 0x107;
const STYLE_BOLD = 0x08,
  STYLE_WIDER = 0x68,
  STYLE_UNDERLINE = 0x10,
  STYLE_SHIFT_ALL = 0x60,
  STYLE_SHIFT_LOW = 0x20,
  STYLE_SHIFT_HIGH = 0x40;
const SPACE = 0x20,
  STYLE_TOGGLE = 0x7c,
  STYLE_PLACEHOLDER = 0x1a,
  LOWER_FIRST = 0x61,
  LOWER_END = 0x7b,
  UPPER_MASK = 0x5f;

// The text drawing's state: memory and the index the original keeps in X from
// one step to the next (see breakLine).
function textState(h) {
  const { mem, wram } = sceneRuntime(h);
  return { mem, wram, state: textDrawingState(wram), x: 0 };
}
// LSR of a word count times (count 1 to 65535), as the original's loop with DEY.
const shiftRight = (value, count) => (count < WORD_BITS ? value >>> count : 0);

// The cursor tile's distance from the window's first text tile, and the text columns
// (a byte) it is divided by: the quotient is the cursor's line, the remainder its column.
const cursorDistance = (state, x) =>
  (state.record(x).cursorTile - state.record(x).firstTile) & WORD_MASK;
const textColumns = (state, x) =>
  ((state.record(x).columns & BYTE_MASK) - BORDER_COLUMNS) & BYTE_MASK;
// Three ASL of a product word and the cursor pixel, added with the carry of the shifts
// (the product's bit 13): the cursor's pixel position on its line.
function linePixel(wram, x, product) {
  const state = textDrawingState(wram);
  const carry = (product >>> (WORD_BITS - PIXEL_SHIFT)) & 1;
  return (((product << PIXEL_SHIFT) & WORD_MASK) + state.record(x).cursorPixel + carry) & WORD_MASK;
}

// 81:ADBA: a cursor left of the window's left text pixel moves right to it.
function alignCursor(wram, x) {
  const state = textDrawingState(wram);
  const column = wordRemainder(cursorDistance(state, x), textColumns(state, x)),
    behind = linePixel(wram, x, column) - state.record(x).leftPixel;
  if (behind >= 0) return;
  const step = -behind & WORD_MASK,
    pixel = ((step & PIXEL_MASK) + state.record(x).cursorPixel) & WORD_MASK,
    carry = pixel >= TILE_PIXELS ? 1 : 0;
  state.record(x).cursorPixel = pixel & PIXEL_MASK;
  state.record(x).cursorTile = (step >>> PIXEL_SHIFT) + state.record(x).cursorTile + carry;
}
// 81:AE14: the pixels left on the cursor's line.
function lineRest(wram, x) {
  const state = textDrawingState(wram);
  const columns = (state.record(x).columns - BORDER_COLUMNS) & WORD_MASK,
    column = wordRemainder(cursorDistance(state, x), columns & BYTE_MASK);
  state.lineWidth = columns << PIXEL_SHIFT;
  state.linePosition = linePixel(wram, x, column);
  return (state.lineWidth - state.linePosition) & WORD_MASK;
}
// 81:AE4D: the cursor moves to the start of the next line, or of the window's first
// line past its last.
function newLine(wram, x) {
  const state = textDrawingState(wram);
  const columns = textColumns(state, x),
    line = wordQuotient(cursorDistance(state, x), columns) & BYTE_MASK,
    // The last line before the reserved rows.
    last = ((state.record(x).rows & BYTE_MASK) - RESERVED_ROWS) & BYTE_MASK,
    next = last < line ? 0 : (line + 1) & BYTE_MASK;
  state.record(x).cursorTile = state.record(x).firstTile + next * columns;
  state.record(x).cursorPixel = 0;
}
// 81:AEC8: close the mask at the pixel offset (a partly drawn tile counts) and note the
// rows to upload.
function closeMask(mem, wram) {
  const state = textDrawingState(wram);
  let rows = state.pendingRows;
  const offset = state.pixelOffset;
  if (offset !== 0) {
    rows = rows + TILE_ROWS;
    state.pendingRows = rows;
    closeMaskTile(mem, rows, offset);
  }
  setMaskUpload(state, rows);
}
// The pixels left of a pixel offset as a pixel byte (all of them from offset 8 on).
const pixelsBefore = (offset) =>
  offset >= TILE_PIXELS ? BYTE_MASK : (BYTE_MASK << (TILE_PIXELS - offset)) & BYTE_MASK;
// The cursor tile's mask rows: the pixels left of the cursor kept, the others cleared
// (at the start the kept ones are the read-back tile's, later they are set).
function maskRows(wram, x, initial) {
  const state = textDrawingState(wram);
  const offset = state.record(x).cursorPixel;
  state.pixelOffset = offset;
  maskFirstTile(wram, pixelsBefore(offset), initial);
}
// The next word's width (from the character index to a space or the end) against the
// pixels left on the line: true when it does not fit. X keeps the word's last character
// (its glyph index).
function measureWord(s) {
  const { mem, state } = s;
  state.workWord = 0;
  state.wordState = 0;
  for (let y = state.characterIndex; ;) {
    const ch = state.buffer.readTextByte(y);
    if (ch === 0 || ch === SPACE) break;
    if (ch === STYLE_TOGGLE) {
      state.styleByte = state.styleByte | STYLE_BOLD;
      state.buffer.writeTextByte(y, STYLE_PLACEHOLDER);
      continue;
    }
    y = (y + 1) & WORD_MASK;
    s.x = ch;
    if (state.styleByte & STYLE_BOLD) state.workLowByte = (state.workLowByte + 1) & BYTE_MASK;
    state.workLowByte = (glyphWidth(mem, ch) + state.workLowByte) & BYTE_MASK;
  }
  return (state.workWord || EMPTY_WORD_WIDTH) >= state.linePixels;
}
// One character step: 'measure' after a word (its bold ends), 'end', or 'glyph' with the
// character (capitals with style 80) in s.character.
function nextCharacter(s) {
  const { state } = s,
    capitals = (state.styleByte & BYTE_SIGN) !== 0;
  const endBold = () => {
    state.styleByte = state.styleByte & ~STYLE_BOLD;
    return 'measure';
  };
  if (state.wordStateByte & BYTE_SIGN) return endBold();
  s.x = state.characterIndex;
  let ch = state.buffer.readTextByte(s.x);
  if (ch === 0) return 'end';
  if (ch === SPACE) {
    if (state.wordStateByte) return endBold();
    state.wordStateByte = (state.wordStateByte - 1) & BYTE_MASK;
  } else state.wordStateByte = (state.wordStateByte + 1) & BYTE_MASK;
  s.x = (s.x + 1) & WORD_MASK;
  state.characterIndex = s.x;
  if (capitals && ch >= LOWER_FIRST && ch < LOWER_END) ch &= UPPER_MASK;
  s.character = ch;
  return 'glyph';
}
// Whether a glyph row is shifted one pixel: every second row (style 60), the lower (20)
// or the upper rows (40).
function shiftedRow(style, row) {
  if ((style & STYLE_SHIFT_ALL) === STYLE_SHIFT_ALL) return (row & 1) === 0;
  if (style & STYLE_SHIFT_LOW) return row < ROW_SHIFT_BOUNDARY;
  if (style & STYLE_SHIFT_HIGH) return row >= ROW_SHIFT_BOUNDARY;
  return false;
}
// Draw the glyph of character at the pixel offset into the mask, its rows from the top
// (row counted down from 7 for the styles), and move the offset (and the pending rows
// past a tile). X ends past the glyph's rows.
function drawGlyph(s, character) {
  const { mem, state } = s,
    style = state.styleByte;
  let width = glyphWidthWord(mem, character) & BYTE_MASK;
  if (state.style & STYLE_WIDER) width++;
  let x = (character << PIXEL_SHIFT) & WORD_MASK;
  for (let row = GLYPH_LAST_ROW; row >= 0; row--) {
    let bits = glyphRow(mem, x);
    if (style & STYLE_BOLD) bits |= bits << 1;
    bits &= BYTE_MASK;
    if (shiftedRow(style, row)) bits = (bits << 1) & BYTE_MASK;
    if (style & STYLE_UNDERLINE && row === 0 && x !== UNDERLINE_SKIP) bits = BYTE_MASK;
    // The row's pixels in the high byte, moved left past a narrow glyph's width, with
    // the pixels within its width inverted, and moved right to the pixel offset.
    let pixels = bits << BYTE_BITS;
    if (width !== TILE_PIXELS) {
      const count = (TILE_PIXELS - width) & WORD_MASK;
      pixels = count < WORD_BITS ? (pixels << count) & WORD_MASK : 0;
    }
    pixels ^= widthMask(mem, width);
    const offset = state.pixelOffset;
    if (offset !== 0) pixels = shiftRight(pixels, offset);
    drawMaskRow(mem.wram, state.pendingRows, pixels);
    state.pendingRows = state.pendingRows + 1;
    x = (x + 1) & WORD_MASK;
  }
  s.x = x;
  const offset = (state.pixelOffset + width) & WORD_MASK;
  state.linePixels = state.linePixels - width;
  state.pixelOffset = offset & PIXEL_MASK;
  // Within the tile the pending rows step back to its start.
  if (offset < TILE_PIXELS) state.pendingRows = state.pendingRows - TILE_ROWS;
}

// The direct renderer used by ordinary text and number printing.
export function* drawTextBuffer(h, events) {
  const s = textState(h),
    { mem, wram, state } = s;
  const pendingMask = () => (state.pendingRows | state.pixelOffset) !== 0;
  yield () => {
    s.x = state.windowArgument;
    alignCursor(wram, s.x);
    state.linePixels = lineRest(wram, s.x);
    state.style = state.record(s.x).style;
    state.pendingRows = 0;
    state.uploadTile = state.record(s.x).cursorTile;
  };
  yield* requestTextUpload(h, events, 'readback');
  yield () => {
    maskRows(wram, s.x, true);
    // The mask loop counts X down past 0.
    s.x = MASK_LOOP_END;
    state.characterIndex = 0;
  };
  // A line break: the mask uploaded if anything is drawn, the cursor on the next line; a
  // space at its start is skipped (then the next word is measured again). With nothing
  // drawn, the window is the index left in X by the step before (as the original).
  function* breakLine() {
    let pending, space;
    yield () => {
      pending = pendingMask();
      if (!pending) return;
      closeMask(mem, wram);
      state.pendingRows = 0;
      s.x = state.windowArgument;
    };
    if (pending) yield* requestTextUpload(h, events, 'buffer');
    yield () => {
      newLine(wram, s.x);
      alignCursor(wram, s.x);
      state.uploadTile = state.record(s.x).cursorTile;
      state.linePixels = lineRest(wram, s.x);
      maskRows(wram, s.x, false);
      s.x = state.characterIndex;
      space = state.buffer.readTextByte(s.x) === SPACE;
      if (!space) return;
      s.x = (s.x + 1) & WORD_MASK;
      state.characterIndex = s.x;
    };
    return space;
  }
  // Text language: a glyph that no longer fits its line is left out.
  const overflows = () =>
    glyphWidth(mem, s.character) + (state.styleByte & STYLE_WIDER ? 1 : 0) > state.linePixels;
  let measure = true;
  for (;;) {
    if (measure) {
      let wide;
      yield () => {
        wide = measureWord(s);
      };
      if (wide && (yield* breakLine())) continue;
    }
    let action;
    yield () => {
      action = nextCharacter(s);
    };
    if (action === 'end') break;
    measure = action === 'measure';
    if (measure) continue;
    if (mem.language && overflows()) continue;
    yield () => drawGlyph(s, s.character);
  }
  let pending;
  yield () => {
    pending = pendingMask();
    if (!pending) return;
    closeMask(mem, wram);
    // The cursor moves past the pending tiles; a half tile (four rows, the carry of the
    // original's shifts) counts as one more.
    const rows = state.pendingRows,
      half = (rows >>> HALF_TILE_SHIFT) & 1;
    s.x = state.windowArgument;
    state.record(s.x).cursorTile = (rows >>> TILE_ROW_SHIFT) + state.record(s.x).cursorTile + half;
    state.record(s.x).cursorPixel = state.pixelOffset;
  };
  if (pending) yield* requestTextUpload(h, events, 'buffer');
}
