// The state bar's cells in the window map buffer, as BG3 map words (Book I PDF 205,
// BG SC data A-10): a font tile with palette 3 and the priority bit; the bottom row
// mirrors the top row vertically and the right cap mirrors the left end horizontally.
// The partial tiles come from the loaded table bar_remainder_tiles (81:B026);
// exceptional doubled indices keep byte reads.
import { tableByteWord } from '../data/named-tables.mjs';
import { WINDOW_BUFFER_LAYOUT } from './window-buffers.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { TILE_H_FLIP, TILE_PALETTE_STEP, TILE_PRIORITY, TILE_V_FLIP } from '../constants/ppu.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const BAR_ATTRIBUTES = TILE_PRIORITY | (3 * TILE_PALETTE_STEP);
// The font tile of each cell in the top (and bottom) row and in the middle row.
const CELL_TILES = Object.freeze({
  end: [0x04, 0x07],
  partialEnd: [0x06, 0x15],
  segment: [0x05, 0x10],
  emptySegment: [null, 0x08],
});
// The bar's rows are map rows 1 to 3 (64 bytes each). Its column offsets count from
// column 19 and wrap in their word, as the original's X: a frame of 65536 segments
// runs past the buffer into bank 7F.
const MAP_ROW_BYTES = 0x40,
  ROWS = Object.freeze({ top: 1, middle: 2, bottom: 3 }),
  ORIGIN_COLUMN = 19;

function writeCell(wram, row, column, word) {
  const origin = ROWS[row] * MAP_ROW_BYTES + ORIGIN_COLUMN * 2,
    offset = origin + (((column - ORIGIN_COLUMN) * 2) & WORD_MASK);
  workspaceMemory(wram).write16Bank0(WINDOW_BUFFER_LAYOUT.map + offset, word);
}

// A cell (end, partialEnd, segment, emptySegment; cap is the end mirrored) of a bar row.
export function writeStateBarCell(wram, row, column, cell) {
  const mirrored = cell === 'cap',
    [outer, middle] = CELL_TILES[mirrored ? 'end' : cell],
    tile = row === 'middle' ? middle : outer;
  writeCell(
    wram,
    row,
    column,
    tile | BAR_ATTRIBUTES | (mirrored ? TILE_H_FLIP : 0) | (row === 'bottom' ? TILE_V_FLIP : 0),
  );
}

// The middle row's partial tile for a table entry (the remainder of the shown value).
export const partialTile = (mem, entry) =>
  tableByteWord(mem, 'bar_remainder_tiles', (entry * 2) & WORD_MASK);
export function writeStateBarPartial(mem, column, entry) {
  writeCell(mem.wram, 'middle', column, partialTile(mem, entry));
}
