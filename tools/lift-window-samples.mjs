// Window samples shared by the lift function tests (tools/lift-function-harness.mjs):
// the window map source of window style 0, recorded upload polls, and random window
// tables with the glove's name window and the notice slots.
import {
  WINDOW_ACTIVE,
  WINDOW_PALETTES,
  WINDOW_COLUMNS,
  WINDOW_FIRST_INDEX,
  WINDOW_LAST_INDEX,
  WINDOW_MAP_OFFSET,
  WINDOW_ROWS,
  WINDOW_TILE_COUNT,
  WINDOW_TILE_INITIAL,
  WINDOW_TILE_START,
  WINDOW_MAP_SOURCE,
  WINDOW_MAP_SOURCE_BANK,
  TEXT_MAP_UPLOAD,
  TEXT_TILE_UPLOAD,
  GLOVE_NAME_WINDOW,
  GLOVE_TARGET_TAG,
  NOTICE_WINDOWS,
} from '../src/data/wram.mjs';
import { NMITIMEN_NMI_ENABLE } from '../src/constants/hardware-registers.mjs';
const HEX = 16;
import { LagFreeFrames } from '../src/vm/frame-events.mjs';
import { readStateByte, writeStateByte } from '../src/state/objects.mjs';
import { streamReference } from '../src/content/packed-streams.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';

// Function comparisons isolate drawing/allocation from the NMI. Service only the
// reached upload boundary; route comparisons retain real NMIs and device writes.
export function liveWindowEvents(h) {
  const events = uploadEvents(),
    frames = new LagFreeFrames({ interruptMask: NMITIMEN_NMI_ENABLE });
  frames.textWait = (_h, _events, _status, pc) => {
    const request = pc === 0x81acb2 ? TEXT_MAP_UPLOAD : pc === 0x81acc0 ? TEXT_TILE_UPLOAD : null;
    if (request === null) throw new Error(`Unexpected window wait ${pc.toString(HEX)}`);
    h.a.mem.write16(request, 0);
    return true;
  };
  events.interrupts = frames;
  return events;
}

// The window list's inputs on both sides: the window map of window style 0 (80:FFAD:
// its colours, then the map) and one recorded poll of the text map upload wait 81:ACAF
// that finds the upload done, for each redraw: the glove's name window, four notice
// windows and the list itself.
const WINDOW_STYLE_0 = 0x80ffad,
  STYLE_COLOURS = 3,
  STYLE_COLOURS_BANK = 5,
  STYLE_COLOUR_BYTES = 6;
// The published source names the stream by its reference (src/content/packed-streams.mjs).
export function windowMapSource(wram, mem) {
  const bank = mem.read8(WINDOW_STYLE_0 + STYLE_COLOURS_BANK),
    colours =
      mem.read8(WINDOW_STYLE_0 + STYLE_COLOURS) |
      (mem.read8(WINDOW_STYLE_0 + STYLE_COLOURS + 1) << BYTE_BITS),
    at = (colours + STYLE_COLOUR_BYTES) & WORD_MASK,
    source = streamReference(mem, (bank << WORD_BITS) | at);
  writeStateByte(wram, WINDOW_MAP_SOURCE_BANK, bank);
  writeStateByte(wram, WINDOW_MAP_SOURCE_BANK + 1, 0);
  writeStateByte(wram, WINDOW_MAP_SOURCE, source & BYTE_MASK);
  writeStateByte(wram, WINDOW_MAP_SOURCE + 1, source >>> BYTE_BITS);
}
const UPLOAD_POLLS = 6;
export const uploadEvents = () => ({
  calls: [],
  mode: 'record-observations',
  values: Array.from({ length: UPLOAD_POLLS }, () => ({
    pc: 0x81acaf,
    address: 0x800000 | TEXT_MAP_UPLOAD,
    width: 2,
    value: 0,
  })),
  waitIndex: 0,
  waitEvents: [],
});

// Up to eight windows with game-sized borders (3 to 20 columns, 3 to 10 rows) and tile
// ranges, some inactive or below the first index; or none.
export function windowTables(wram, rnd, pick) {
  const put = (at, value) => {
    writeStateByte(wram, at, value & 0xff);
    writeStateByte(wram, at + 1, (value >>> 8) & 0xff);
  };
  put(WINDOW_LAST_INDEX, pick([0xffff, 2 * rnd(8)]));
  put(WINDOW_FIRST_INDEX, pick([0, 0, 2 * rnd(4)]));
  for (let x = 0; x < 16; x += 2) {
    const start = 0x40 + rnd(0x100);
    put(WINDOW_ACTIVE + x, pick([0, 1, rnd(0x10000)]));
    put(WINDOW_COLUMNS + x, 3 + rnd(18));
    put(WINDOW_ROWS + x, 3 + rnd(8));
    put(WINDOW_MAP_OFFSET + x, rnd(0x200));
    put(WINDOW_TILE_START + x, start);
    put(WINDOW_TILE_INITIAL + x, start + rnd(0x20));
    put(WINDOW_TILE_COUNT + x, 1 + rnd(0x40));
    put(WINDOW_PALETTES + x, pick([0, 1, rnd(8)]));
  }
  // The windows the entry releases: the glove's name window (with a target or none)
  // and the notice slots (used or not), the last window often among them.
  const last =
      readStateByte(wram, WINDOW_LAST_INDEX) | (readStateByte(wram, WINDOW_LAST_INDEX + 1) << 8),
    window = () => pick([2 * rnd(8), last & 0xe]);
  put(GLOVE_TARGET_TAG, pick([0xffff, rnd(0x8000), 0x8000 | rnd(0x8000)]));
  put(GLOVE_NAME_WINDOW, window());
  for (let x = 0; x < 8; x += 2) put(NOTICE_WINDOWS + x, pick([0xffff, window(), window()]));
}
