// Window allocation and text clearing over named records. The upload protocol remains
// the presentation boundary for phase 5.
import { windowState, windowManagerState } from '../state/windows.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { requestTextUpload } from './text-uploads.mjs';
import { drawWindow, requestUploadCall } from './window-list.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const INDEX_LIMIT = 0x20,
  RIGHT_LIMIT = 0x1f,
  BOTTOM_LIMIT = 0x1b,
  BORDER_CELLS = 2,
  MAP_ROW_SHIFT = 5,
  MAP_ROW_CARRY_BIT = 11,
  TILE_PIXEL_SHIFT = 3,
  // The window's first map cell; the original kept its byte offset in a word.
  CELL_MASK = WORD_MASK >>> 1,
  TILE_BYTE_SHIFT = 4,
  // Text tiles 27 to 3FF follow the font and the window style's tiles.
  TILE_LIMIT = 0x400,
  TILE_WRAP_START = 0x27,
  // The original kept the tiles with the map word's priority bit (2000) and compared the
  // word sum with 2400: sums from E000 on (a negative count, rows below 2) wrapped there.
  WRAPPED_SUMS = 0xe000;
// The rows byte counts as signed (the original multiplies on the PPU's signed
// multiplier, 16 by 8 bits) and the product's low word is the tile count.
const BYTE_SIGN_SHIFT = 24;
function clamp(args, position, extent, limit) {
  if ((args[position] - 1) & WORD_SIGN) {
    args[position] = 1;
    return;
  }
  const last = (limit - args[extent]) & WORD_MASK;
  if (last < args[position]) args[position] = last;
}
function allocateTiles({ mem }, handle) {
  const state = windowManagerState(mem.wram),
    record = windowState(mem.wram, handle);
  const columns = ((state.opening.columns & BYTE_MASK) - BORDER_CELLS) & BYTE_MASK,
    rows =
      (((state.opening.rows & BYTE_MASK) - BORDER_CELLS) << BYTE_SIGN_SHIFT) >> BYTE_SIGN_SHIFT;
  let first = state.nextTile;
  const count = (columns * rows) & WORD_MASK;
  record.tileCount = count;
  const add = (left, right) => {
    const result = (left + right) & WORD_MASK;
    state.nextTile = result;
    return result;
  };
  const end = add(count, first);
  if (end >= TILE_LIMIT && end < WRAPPED_SUMS) {
    first = TILE_WRAP_START;
    add(TILE_WRAP_START, count);
  }
  return first;
}
export const requestTileClear = (h, events) =>
  clearTiles(h, events, windowManagerState(h.a.mem.wram).windowArgument);
function* clearTiles(h, events, handle) {
  const { mem } = h.a,
    state = windowManagerState(mem.wram),
    record = windowState(mem.wram, handle);
  yield* requestTextUpload(h, events, 'tileClear', () => {
    state.clearTile = record.firstTile;
    state.tileUploadBytes = record.tileCount << TILE_BYTE_SHIFT;
  });
}
export function* openWindow(h, events) {
  const runtime = sceneRuntime(h),
    { mem, wram } = runtime,
    state = windowManagerState(mem.wram);
  let handle;
  yield () => {
    handle = (state.lastIndex + 2) & WORD_MASK;
    if (handle >= INDEX_LIMIT) return;
    state.lastIndex = handle;
    const args = state.opening,
      record = windowState(mem.wram, handle);
    clamp(args, 'left', 'columns', RIGHT_LIMIT);
    clamp(args, 'top', 'rows', BOTTOM_LIMIT);
    const top = args.top,
      shifted = (top << MAP_ROW_SHIFT) & WORD_MASK;
    record.mapCell = (shifted + args.left + ((top >>> MAP_ROW_CARRY_BIT) & 1)) & CELL_MASK;
    record.columns = args.columns;
    record.widthPixels = (args.columns - BORDER_CELLS) << TILE_PIXEL_SHIFT;
    record.rows = args.rows;
    record.palette = args.palette;
    for (const field of ['cursorPixel', 'leftPixel', 'style', 'unidentified']) record[field] = 0;
    record.active--;
    const first = allocateTiles(runtime, handle);
    for (const field of ['firstTile', 'initialTile', 'cursorTile']) record[field] = first;
    state.windowArgument = handle;
  };
  if (handle >= INDEX_LIMIT) return;
  yield* clearTiles(h, events, handle);
  yield () => drawWindow(wram, handle);
  yield* requestUploadCall(h, events);
}
export function* openWindowAt(h, events, [left, top, columns, rows], palette = 0) {
  const state = windowManagerState(h.a.mem.wram);
  yield () => {
    Object.assign(state.opening, { left, top, columns, rows, palette });
  };
  yield* openWindow(h, events);
  return state.windowArgument;
}
export function* clearWindowText(h, events, window) {
  const state = windowManagerState(h.a.mem.wram);
  yield () => {
    state.windowArgument = window;
  };
  yield* clearTiles(h, events, window);
}
