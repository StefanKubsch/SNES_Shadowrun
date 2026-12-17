// Part graphics of the object types (docs/ROM-FREE.md, step 2). A part of an
// object type (src/data/object-types.mjs) selects graphic g; $81:903E reads
// the long pointer at $96:C3FA + 3 g into DP 14/16 (proof/system/main-scene-layers.mjs)
// and walks the graphic at [14]:
// - byte 0: low nibble rows - 1 (DP 41, outer loop, each row moves the high
//   byte of DP 38 by one), high nibble cells per row - 1 (DP 44/47, inner
//   loop, each cell adds 2 to DP 38),
// - byte 1: bit 7 set (D14 = 7FFE) gives only the first cell of each row a
//   depth byte, clear (D14 = 0) gives every cell one; bits 0-6 go through
//   8CE0 to the palette bits (DP 4A), as the attribute byte of a tileset,
// - per cell the optional depth byte (added to DP 3E, giving DP 50) and a
//   word, the tile stack entry (XOR the flip bits in DP 35); a zero word
//   leaves the cell empty.
// The table has 658 entries and ends at 96:CBB0, exactly where the graphics
// continue. The graphics lie back to back in nine runs, mostly filling the
// ends of banks; each run ends at a bank end (up to two bytes before it), at
// the table or, for the last, at 96:FD19. The 64 bytes at 8D:FD78 inside
// graphic 70 are also sent to VRAM by DMA as OBJ characters (vm-vram.json);
// those bytes are shared and must stay equal in both files.
// Native form assets/vm-object-graphics.json: per graphic its attribute, the
// depth mode (cell or row) and its rows of cells, a cell being "DD.WWWW" with
// a depth byte or "WWWW" without; per run the order of its graphics.
import { VmFault } from '../vm/memory.mjs';
import {
  WORD_MASK,
  BYTE_HEX_DIGITS,
  HEX_RADIX,
  WORD_BITS,
  WORD_HEX_DIGITS,
  LONG_BYTES,
  NIBBLE_MASK,
} from '../constants/bits.mjs';

export const GRAPHIC_TABLE = 0x96c3fa,
  GRAPHICS = 658;
export const GRAPHIC_RUNS = [
  [0x81fff2, 0x820000],
  [0x85ffe7, 0x85ffff],
  [0x88ffe3, 0x890000],
  [0x8bfe15, 0x8bfffd],
  [0x8cff62, 0x8d0000],
  [0x8dfcf8, 0x8e0000],
  [0x95f740, 0x95ffff],
  [0x968000, GRAPHIC_TABLE],
  [0x96cbb0, 0x96fd19],
];
export const hex2 = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(BYTE_HEX_DIGITS, '0');
export const hex4 = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(WORD_HEX_DIGITS, '0');
export const label = (cpu) => `${hex2(cpu >> WORD_BITS)}:${hex4(cpu & WORD_MASK)}`;
// Graphic: size byte (columns - 1 in the high, rows - 1 in the low nibble),
// attribute byte (bits 0-6, bit 7: one depth byte per row instead of per cell),
// then per cell an optional depth byte and a word. Table entries are long pointers.
const MAX_CELLS = NIBBLE_MASK + 1,
  CELL_BYTES = 3;
export const ATTRIBUTE_MASK = 0x7f,
  ENTRY_BYTES = LONG_BYTES;

const need = (ok, reason, n) => {
  if (!ok) throw new VmFault(reason, n);
};

// Lays each run's graphics back to back in its order; a run must not grow past its
// end. Only tools write their bytes and the table (tools/image-content.mjs).
export function objectGraphicRecords({ graphics, runs }) {
  need(graphics.length === GRAPHICS && runs.length === GRAPHIC_RUNS.length, 'graphics_required');
  const seen = new Set();
  const layout = [];
  runs.forEach((run, r) => {
    const [start, end] = GRAPHIC_RUNS[r];
    need(run.start === label(start) && run.end === label(end), 'graphic_run_required', r);
    let at = start;
    for (const n of run.graphics) {
      need(
        Number.isInteger(n) && n >= 0 && n < GRAPHICS && !seen.has(n),
        'graphic_run_required',
        r,
      );
      seen.add(n);
      const { attribute, depth, rows } = graphics[n];
      const cells = rows.map((row) => row.split(' '));
      const width = cells[0].length,
        rowDepth = depth === 'row';
      need(
        Number.isInteger(attribute) &&
          attribute >= 0 &&
          attribute <= ATTRIBUTE_MASK &&
          (rowDepth || depth === 'cell'),
        'graphic_header_required',
        n,
      );
      need(
        cells.length >= 1 &&
          cells.length <= MAX_CELLS &&
          width >= 1 &&
          width <= MAX_CELLS &&
          cells.every((row) => row.length === width),
        'graphic_size_required',
        n,
      );
      need(
        cells.every((row) =>
          row.every((cell, c) =>
            (!rowDepth || c === 0 ? /^[0-9A-F]{2}\.[0-9A-F]{4}$/ : /^[0-9A-F]{4}$/).test(cell),
          ),
        ),
        'graphic_cell_required',
        n,
      );
      const size = 2 + cells.length * (CELL_BYTES * width - (rowDepth ? width - 1 : 0));
      need(at + size <= end, 'graphic_layout_changed', n);
      const graphic = {
        token: at,
        end: at + size,
        attribute,
        rowDepth,
        rows: cells.length,
        columns: width,
        depths: new Uint8Array(rowDepth ? cells.length : cells.length * width),
        tiles: new Uint16Array(cells.length * width),
      };
      layout[n] = graphic;
      at += size;
      let tileIndex = 0,
        depthIndex = 0;
      for (const row of cells)
        for (const cell of row) {
          const [depthByte, word] = cell.includes('.') ? cell.split('.') : [null, cell];
          const depth = depthByte === null ? null : parseInt(depthByte, HEX_RADIX),
            value = parseInt(word, HEX_RADIX);
          if (depth !== null) graphic.depths[depthIndex++] = depth;
          graphic.tiles[tileIndex++] = value;
        }
    }
  });
  need(seen.size === GRAPHICS, 'graphics_required');
  return { graphics: layout };
}
