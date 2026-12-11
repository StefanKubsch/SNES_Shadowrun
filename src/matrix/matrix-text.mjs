// Matrix message ring, typed text window and gradually changing gauges.
// Texts wait in a ring of eight entries and are typed one character per delay
// into a text layer row that the NMI copies to the layer's map; edited language texts replace the
// cartridge bytes of an entry (src/data/matrix-text-edits.mjs).
import { taskStop } from '../system/task-stop.mjs';
import { VmFault } from '../vm/memory.mjs';
import { MATRIX_COUNT_TEXT } from '../data/matrix-text-edits.mjs';
import { MATRIX_POSITION_BITS, MATRIX_TEXTS } from '../data/matrix-texts.mjs';
import { MATRIX_BUFFERS, matrixBankWord, setMatrixBankWord } from '../state/matrix-bank.mjs';
import {
  matrixCursorWord,
  matrixMessages,
  matrixNextCursor,
  matrixTextAddress,
  matrixTextCursor,
} from '../content/matrix.mjs';
import { queueLayerCopy } from '../platform/matrix-transfers.mjs';
import { matrixTextWindowState, MATRIX_TEXT_CONTENT } from '../state/matrix-text.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { TILE_H_FLIP, TILE_PALETTE_STEP, TILE_PRIORITY, TILE_SIZE } from '../constants/ppu.mjs';

// Text ring: eight entries of four bytes (text cursor word, bank word). The current
// text pointer stays in shared state between frames.
const QUEUE_ENTRY_BYTES = 4,
  QUEUE_ENTRIES = 8,
  QUEUE_BYTES = QUEUE_ENTRY_BYTES * QUEUE_ENTRIES;
// The text cursor is a word position in the text layer's map (row times 32 plus column);
// the window starts at row 0, column 2. The intro (before the grid) types 16 columns
// into 24 lines, the matrix 32 columns into 9.
export const TEXT_HOME = 2,
  TEXT_ROW_MASK = 0x3e0,
  MAP_ROW_WORDS = 0x20,
  GAME_TEXT_COLUMNS = 0x20,
  GAME_TEXT_LINES = 9;
const INTRO_TEXT_COLUMNS = 0x10,
  INTRO_TEXT_LINES = 0x18,
  NEW_LINE_DELAY = 3,
  FIRST_CHARACTER = 0x20;
// Text commands below character 20 (from the command table): 1-3 select palette 0-2, 4 starts a
// line, 5 pauses for the frames in the next byte, 6 steps the cursor back.
const COMMAND_PALETTE_LAST = 3,
  COMMAND_NEW_LINE = 4,
  COMMAND_PAUSE = 5,
  COMMAND_BACK = 6;
// Gauges: a row of tiles in the Matrix bank (cap, full tiles, one partial tile, empty tiles,
// mirrored cap) for a width in pixels; health is 100 pixels wide, memory 64.
const {
    gaugeWidth: GAUGE_WIDTH,
    gaugeFull: GAUGE_FULL,
    gaugePartial: GAUGE_PARTIAL,
    gaugeEmpty: GAUGE_EMPTY,
    gaugeCap: GAUGE_CAP,
  } = MATRIX_BUFFERS,
  HEALTH_GAUGE_WIDTH = 100,
  HEALTH_GAUGE_ROW = MATRIX_BUFFERS.healthGauge,
  HEALTH_GAUGE_POSITION = 0x6c1,
  MEMORY_GAUGE_WIDTH = 0x40,
  MEMORY_GAUGE_ROW = MATRIX_BUFFERS.memoryGauge,
  MEMORY_GAUGE_POSITION = 0x701,
  TILE_SHIFT = 3,
  PIXEL_MASK = TILE_SIZE - 1;
// Language edits: digits of the IC count text.
const FIRST_COUNT = 0x31,
  LAST_COUNT = 0x38;

const next = (offset) =>
  offset + QUEUE_ENTRY_BYTES >= QUEUE_BYTES ? 0 : offset + QUEUE_ENTRY_BYTES;

// Edited language texts (memory.matrixTextEdits) follow the ring slots: queueing
// records the edit of the slot, starting a text activates it.
function slotOf(offset) {
  const slot = offset / QUEUE_ENTRY_BYTES;
  if (!Number.isInteger(slot) || slot < 0 || slot >= QUEUE_ENTRIES)
    throw new VmFault('matrix_edit_queue_required');
  return slot;
}
function captureEdit(mem, pointer) {
  const textState = matrixTextWindowState(mem);
  if (!mem.matrixTextEdits && !mem.matrixTextState) return;
  const edit = mem.matrixTextEdits?.get(
    pointer === MATRIX_TEXT_CONTENT.countText ? MATRIX_COUNT_TEXT : pointer,
  );
  const slot = slotOf(textState.textQueueEnd);
  if (!mem.matrixTextState && !edit) return;
  let stream = null;
  if (edit) {
    let bytes = edit.bytes;
    if (edit.countIndex !== -1) {
      const digit = textState.countDigit;
      if (digit < FIRST_COUNT || digit > LAST_COUNT)
        throw new VmFault('matrix_edit_count_required');
      bytes = bytes.slice();
      bytes[edit.countIndex] = digit;
    }
    stream = {
      bytes,
      position: 0,
      originalEnd:
        pointer === MATRIX_TEXT_CONTENT.countText
          ? MATRIX_TEXT_CONTENT.countTextEnd
          : edit.originalEnd,
    };
  }
  mem.matrixTextState ??= { slots: Array(QUEUE_ENTRIES).fill(null), active: null };
  // An unedited text in the slot also discards the edit queued there before.
  mem.matrixTextState.slots[slot] = stream;
}
function readText(mem) {
  const textState = matrixTextWindowState(mem);
  const active = mem.matrixTextState?.active;
  if (!active) {
    return matrixCursorWord(mem, (textState.pointerBank << WORD_BITS) | textState.pointer);
  }
  if (active.position >= active.bytes.length - 1) throw new VmFault('matrix_edit_stream_required');
  return active.bytes[active.position] | (active.bytes[active.position + 1] << BYTE_BITS);
}
function advanceText(mem) {
  const textState = matrixTextWindowState(mem);
  const active = mem.matrixTextState?.active;
  if (active) active.position++;
  else
    textState.pointer = matrixNextCursor(
      mem,
      (textState.pointerBank << WORD_BITS) | textState.pointer,
    );
}
// An edited text parks the cartridge pointer at the original terminator, so idle
// calls and a later reset never replay the start of the original text.
function finishText(mem) {
  const textState = matrixTextWindowState(mem);
  const state = mem.matrixTextState;
  if (!state?.active) return;
  const end = (textState.pointerBank << WORD_BITS) | (state.active.originalEnd & WORD_MASK);
  textState.pointer = matrixTextCursor(mem, end);
  state.active = null;
}

// Empty the window: cursor home, no lines, no scroll, an empty ring.
export function resetTextWindow(m) {
  const textState = matrixTextWindowState(m.mem);
  m.mem.matrixTextState = null;
  textState.textCursor = TEXT_HOME;
  textState.textCursorShown = TEXT_HOME;
  for (const name of [
    'textLine',
    'textScroll',
    'textPalette',
    'textCount',
    'colourCycleA',
    'colourCycleB',
    'textQueueStart',
    'textQueueEnd',
    'textBusy',
  ])
    textState[name] = 0;
  textState.textColumns = INTRO_TEXT_COLUMNS;
  textState.textLines = INTRO_TEXT_LINES;
}
// Queue the text cursor with the word stored as the entry's bank; message lists store
// their next byte in its upper half. Edits follow the text's address.
function queueCursor(m, cursor, bankWord) {
  const textState = matrixTextWindowState(m.mem),
    bank = (bankWord & BYTE_MASK) << WORD_BITS;
  captureEdit(m.mem, (matrixTextAddress(m.mem, bank | cursor) & WORD_MASK) | bank);
  const at = textState.textQueueEnd;
  textState.writeQueueAddress(at, cursor);
  textState.writeQueueBank(at, bankWord);
  textState.textQueueEnd = next(at);
}
// Queue a loaded Matrix text by its index from 1 (MATRIX_TEXT), from its start.
export const queueMatrixText = (m, index) =>
  queueCursor(m, index << MATRIX_POSITION_BITS, MATRIX_TEXTS >>> WORD_BITS);
// Queue the text at a long address.
export const queueText = (m, text, bankWord = text >>> WORD_BITS) =>
  queueCursor(
    m,
    matrixTextCursor(m.mem, ((bankWord & BYTE_MASK) << WORD_BITS) | (text & WORD_MASK)),
    bankWord,
  );
// Queue the message list of the current system.
export function queueSystemMessages(m) {
  const textState = matrixTextWindowState(m.mem);
  for (const { text, bankWord } of matrixMessages(m.mem, textState.messages))
    queueCursor(m, text, bankWord);
}
// Take the next queued text and start typing it after one frame.
function startNextText(m) {
  const textState = matrixTextWindowState(m.mem);
  const { mem } = m,
    at = textState.textQueueStart;
  if (at === textState.textQueueEnd) return;
  const state = mem.matrixTextState;
  if (state) {
    const slot = slotOf(at);
    state.active = state.slots[slot];
    state.slots[slot] = null;
  }
  textState.pointer = textState.readQueueAddress(at);
  textState.pointerBank = textState.readQueueBank(at);
  textState.textQueueStart = next(at);
  textState.textDelay = 1;
}
// A text command; returns true when typing stops for this frame.
function runTextCommand(m, command) {
  const textState = matrixTextWindowState(m.mem);
  const { mem } = m;
  if (command >= 1 && command <= COMMAND_PALETTE_LAST) {
    textState.textPalette = (command - 1) * TILE_PALETTE_STEP;
    return false;
  }
  if (command === COMMAND_NEW_LINE) {
    const cursor = ((textState.textCursor + MAP_ROW_WORDS) & TEXT_ROW_MASK) | TEXT_HOME;
    textState.textCursor = cursor;
    textState.textLine++;
    // A full window scrolls one text row up.
    const lines = textState.textLines;
    if (textState.textLine >= lines) {
      textState.textLine = lines;
      textState.textScroll = textState.textScroll + TILE_SIZE;
    }
    textState.textDelay = NEW_LINE_DELAY;
  } else if (command === COMMAND_PAUSE) {
    const frames = readText(mem) & BYTE_MASK;
    advanceText(mem);
    textState.textDelay = frames;
  } else if (command === COMMAND_BACK) {
    textState.textCursor = textState.textCursor - 1;
    textState.textDelay = 1;
  } else taskStop('matrix_text_command_frontier', { command });
  return true;
}
// Type the queued texts, one character per delay. Returns false once the
// last text has ended and the ring is empty.
export function typeText(m) {
  const textState = matrixTextWindowState(m.mem);
  const { mem, wram } = m;
  if (textState.textBusy === 0) {
    startNextText(m);
    textState.textBusy++;
  }
  const delay = (textState.textDelay - 1) & WORD_MASK;
  textState.textDelay = delay;
  if (delay !== 0) return true;
  textState.textDelay = 1;
  const start = textState.textCursor;
  textState.textFill = 0;
  textState.textCount = 0;
  let columns = textState.textColumns;
  for (;;) {
    const character = readText(mem) & BYTE_MASK;
    if (character === 0) {
      textState.textBusy = 0;
      finishText(mem);
      return textState.textQueueEnd !== textState.textQueueStart;
    }
    if (character < FIRST_CHARACTER) {
      advanceText(mem);
      if (runTextCommand(m, character)) break;
      continue;
    }
    const tile =
      matrixBankWord(mem, MATRIX_BUFFERS.characterTiles + (character - FIRST_CHARACTER) * 2) |
      TILE_PRIORITY |
      textState.textPalette;
    const fill = textState.textFill;
    setMatrixBankWord(mem, MATRIX_BUFFERS.textRow + fill, tile);
    textState.textFill = fill + 2;
    advanceText(mem);
    textState.textCount = textState.textCount + 2;
    textState.textCursor++;
    columns = (columns - 1) & WORD_MASK;
    if (columns === 0) break;
  }
  const bytes = textState.textCount;
  if (bytes !== 0) {
    queueLayerCopy(wram, bytes, MATRIX_BUFFERS.textRow, 'text', start);
    textState.copiesPending++;
  }
  return true;
}

// Draw a gauge row for value pixels at the row offset in the Matrix bank and queue it for
// the text layer at word position. The row width comes from GAUGE_WIDTH.
function drawGauge(m, value, row, position) {
  const textState = matrixTextWindowState(m.mem);
  const { mem } = m,
    put = (offset, tile) => setMatrixBankWord(mem, row + offset, tile);
  let tiles = matrixBankWord(mem, GAUGE_WIDTH) >>> TILE_SHIFT,
    full = value >>> TILE_SHIFT,
    offset = 2;
  const partial = matrixBankWord(mem, GAUGE_PARTIAL + ((value & PIXEL_MASK) ^ PIXEL_MASK) * 2),
    cap = matrixBankWord(mem, GAUGE_CAP);
  put(0, cap);
  put(((tiles + 1) * 2) & WORD_MASK, cap | TILE_H_FLIP);
  let filled = false;
  if (full !== 0) {
    const tile = matrixBankWord(mem, GAUGE_FULL);
    do {
      put(offset, tile);
      offset = (offset + 2) & WORD_MASK;
      tiles = (tiles - 1) & WORD_MASK;
      full = (full - 1) & WORD_MASK;
    } while (full !== 0);
    filled = tiles === 0;
  }
  if (!filled) {
    put(offset, partial);
    offset = (offset + 2) & WORD_MASK;
    tiles = (tiles - 1) & WORD_MASK;
    if (tiles !== 0) {
      const tile = matrixBankWord(mem, GAUGE_EMPTY);
      do {
        put(offset, tile);
        offset = (offset + 2) & WORD_MASK;
        tiles = (tiles - 1) & WORD_MASK;
      } while (tiles !== 0);
    }
  }
  const bytes = (((matrixBankWord(mem, GAUGE_WIDTH) >>> TILE_SHIFT) + 2) * 2) & WORD_MASK;
  queueLayerCopy(m.wram, bytes, row, 'text', position);
  textState.copiesPending++;
}
// One step of a shown value towards its value.
function stepShown(textState, shown, value) {
  const target = textState[value],
    current = textState[shown];
  if (target !== current) textState[shown] = target > current ? current + 1 : current - 1;
}
// Step the shown memory and health one unit towards their values and redraw both
// gauges. The death counter is the shown health.
export function updateGauges(m) {
  const textState = matrixTextWindowState(m.mem);
  const { mem } = m;
  stepShown(textState, 'memoryShown', 'memory');
  stepShown(textState, 'deathCounter', 'health');
  setMatrixBankWord(mem, GAUGE_WIDTH, HEALTH_GAUGE_WIDTH);
  drawGauge(m, textState.deathCounter >>> 1, HEALTH_GAUGE_ROW, HEALTH_GAUGE_POSITION);
  setMatrixBankWord(mem, GAUGE_WIDTH, MEMORY_GAUGE_WIDTH);
  drawGauge(m, textState.memoryShown, MEMORY_GAUGE_ROW, MEMORY_GAUGE_POSITION);
}
