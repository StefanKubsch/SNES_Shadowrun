// The window map buffer: the text layer's map of the game screen, 32 cells per row, one
// BG3 map word per cell (Book I PDF 205, BG SC data A-10: name, palette, priority and
// flips). Windows name their cells by position (row times 32 plus column); this module
// encodes the frame pieces and text cells and fills the map from the window style.
import { WINDOW_BUFFER_FIELDS, WINDOW_BUFFER_LAYOUT, windowBuffers } from './window-buffers.mjs';
import { indexedField } from '../state/named-fields.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { UNPACK_7E, unpackLong } from '../system/unpack.mjs';
import { TILE_H_FLIP, TILE_PALETTE_STEP, TILE_PRIORITY, TILE_V_FLIP } from '../constants/ppu.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The frame pieces are font tiles 1 (corner), 2 (top and bottom edge) and 3 (side edge),
// in front of the backgrounds; the right side mirrors horizontally, the bottom vertically.
const CORNER = 1,
  EDGE_ACROSS = 2,
  EDGE_DOWN = 3;
const piece = (tile, right, bottom) =>
  TILE_PRIORITY | tile | (right ? TILE_H_FLIP : 0) | (bottom ? TILE_V_FLIP : 0);
const FRAME_PIECES = Object.freeze({
  topLeft: piece(CORNER, false, false),
  top: piece(EDGE_ACROSS, false, false),
  topRight: piece(CORNER, true, false),
  left: piece(EDGE_DOWN, false, false),
  right: piece(EDGE_DOWN, true, false),
  bottomLeft: piece(CORNER, false, true),
  bottom: piece(EDGE_ACROSS, false, true),
  bottomRight: piece(CORNER, true, true),
});

// A cell's map word; a cell outside the map stops the task. Cells wrap at 15 bits, as
// the original's byte offsets in their word.
const CELL_MASK = WORD_MASK >>> 1;
const mapCells = new WeakMap();
function writeCell(wram, cell, word) {
  let cells = mapCells.get(wram);
  if (!cells) mapCells.set(wram, (cells = []));
  cells[cell] ??= indexedField(wram, WINDOW_BUFFER_FIELDS, windowBuffers, 'map', cell);
  cells[cell].set(word);
}

// A frame piece of a window in its palette (the map word's palette bits).
export function writeWindowFrame(wram, cell, name, palette) {
  writeCell(wram, cell, FRAME_PIECES[name] | (palette * TILE_PALETTE_STEP));
}
// A row of text cells showing text tiles from tile on, in front of the backgrounds: the
// map word counts up on its own from the first tile's word with the palette, as the
// original's did.
export function writeWindowTextRow(wram, cell, tile, palette, count) {
  let word = ((tile + TILE_PRIORITY) & WORD_MASK) | (palette * TILE_PALETTE_STEP);
  do {
    writeCell(wram, cell, word);
    word = (word + 1) & WORD_MASK;
    cell = (cell + 1) & CELL_MASK;
    count--;
  } while (count > 0);
}

// 81:A9B2: the window map stream (a source in the bank word) unpacked into the buffer,
// then the tile bias 2017 (the style's tiles after the 17 font tiles, in front) added to
// every word from the last down, each addition taking the carry of the one before.
// Accesses are not wrapped to the map.
const WINDOW_MAP_LAST_WORD_OFFSET = 0x73e,
  WINDOW_MAP_TILE_BIAS = 0x2017;
export function loadWindowMap(mem, source, bankWord) {
  const { wram } = mem,
    raw = workspaceMemory(wram),
    map = WINDOW_BUFFER_LAYOUT.map;
  unpackLong(mem, source & WORD_MASK, bankWord, map, UNPACK_7E);
  let carry = 0;
  for (let x = WINDOW_MAP_LAST_WORD_OFFSET; x >= 0; x -= 2) {
    const sum = raw.read16Bank0(map + x) + WINDOW_MAP_TILE_BIAS + carry;
    raw.write16Bank0(map + x, sum);
    carry = sum >>> WORD_BITS;
  }
}
