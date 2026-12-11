// Draw active windows through named records, preserving live map and workspace aliases.
import { windowDrawingState } from '../state/window-drawing.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { requestTextUpload } from './text-uploads.mjs';
import { unpackWindowMap } from './game-screen.mjs';
import { windowManagerState } from '../state/windows.mjs';
import { windowsText } from '../state/windows-text.mjs';
import { ownedField } from '../state/named-fields.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { writeWindowFrame, writeWindowTextRow } from '../platform/window-map.mjs';

// The window map has 32 cells per row; a window's frame takes two of its columns and rows.
const MAP_ROW_CELLS = 0x20,
  BORDER_CELLS = 2,
  // The original's byte offsets wrapped in their word: cells wrap at 15 bits.
  CELL_MASK = WORD_MASK >>> 1;

// Draw a window's frame and text cells into the window map from its map cell (81:AD92's
// body): the frame pieces in the window's palette, the text cells counting up from
// its initial tile and wrapping to its first tile at the end of its range. Counts retain
// word wrap, including a zero count's full loop.
export function drawWindow(wram, x) {
  const state = windowDrawingState(wram),
    record = state.record(x);
  let y;
  const put = (name) => {
    writeWindowFrame(wram, y, name, state.palette);
    y = (y + 1) & CELL_MASK;
  };
  const nextRow = () => {
    const next = (state.mapRow + MAP_ROW_CELLS) & CELL_MASK;
    state.mapRow = next;
    y = next;
  };
  const across = (name) => {
    let n = state.columns;
    do {
      put(name);
      n = (n - 1) & WORD_MASK;
    } while (n);
  };
  state.window = x;
  state.tile = record.initialTile;
  state.palette = record.palette;
  state.mapRow = record.mapCell;
  y = state.mapRow;
  put('topLeft');
  state.columns = record.columns - BORDER_CELLS;
  across('top');
  put('topRight');
  let rows = (record.rows - BORDER_CELLS) & WORD_MASK;
  do {
    nextRow();
    put('left');
    // The row's text cells, from the current tile (0 cells count as 65536).
    const cells = state.columns & WORD_MASK || WORD_MASK + 1;
    writeWindowTextRow(wram, y, state.tile, state.palette, cells);
    state.tile = state.tile + cells;
    y = (y + cells) & CELL_MASK;
    state.cellsLeft = 0;
    put('right');
    // The tiles wrap to the window's first text tile at the end of its range.
    const window = state.window,
      current = state.record(window),
      start = current.firstTile;
    if (((state.tile - start) & WORD_MASK) >= current.tileCount) state.tile = start;
    rows = (rows - 1) & WORD_MASK;
  } while (rows);
  nextRow();
  put('bottomLeft');
  across('bottom');
  put('bottomRight');
}

// The text map upload for direct callers such as window opening.
export const requestUploadCall = (h, events) => requestTextUpload(h, events, 'map');

// Draw the window list (81:AD92) and wait for its upload directly.
export function* drawWindowListSequence(h, events) {
  yield* windowListBody(h, events);
}

// The dialog window's list redrawn (80:CDA8), a sequence for the script native: the
// dialog window as the list's first argument, then its redraw and optional RTS.
export function* redrawDialogWindowListSequence(h, events) {
  const mem = h.a.mem,
    manager = windowManagerState(mem.wram),
    dialogWindow = ownedField(mem.wram, windowsText, 'dialogWindow');
  yield () => {
    manager.windowArgument = dialogWindow.get();
  };
  yield* drawWindowListSequence(h, events);
}

// 81:AEB0: redraw from the first window after clearing the first index.
export function* resetWindowList(h, events) {
  yield () => {
    windowManagerState(h.a.mem.wram).firstIndex = 0;
  };
  yield* drawWindowListSequence(h, events);
}
// The shared list body; memory and upload requests are explicit.
function* windowListBody(h, events) {
  const m = sceneRuntime(h),
    { wram } = m;
  yield () => unpackWindowMap(m);
  yield () => {
    const state = windowDrawingState(wram),
      manager = state.manager,
      last = manager.lastIndex;
    if (last & WORD_SIGN) return;
    for (let x = 0; x <= last; x += 2)
      if (x >= manager.firstIndex && state.record(x).active) drawWindow(wram, x);
  };
  yield* requestTextUpload(h, events, 'map');
}
