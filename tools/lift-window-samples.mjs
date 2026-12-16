// Window samples shared by the lift function tests (tools/lift-function-harness.mjs):
// the window map source of window style 0.
import { WINDOW_MAP_SOURCE, WINDOW_MAP_SOURCE_BANK } from '../src/data/wram.mjs';
import { writeStateByte } from '../src/state/objects.mjs';
import { streamReference } from '../src/content/packed-streams.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';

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
