import { sceneShapeWord, scenePlacementWord } from '../data/scenes.mjs';
import { publishedTileset, tilesetAddress } from '../content/tileset-records.mjs';
import { graphicAddress, publishedGraphic } from '../content/graphic-records.mjs';
import { definitionAddress, sceneDefinition } from '../content/object-records.mjs';
import { tileStacksState, TILE_STACK_LAYOUT } from '../state/tile-stacks.mjs';
import {
  sceneBuildingState,
  SHAPE_GEOMETRY,
  SCENE_RECORD_START,
  SCENE_GEOMETRY,
} from '../state/scene-building.mjs';
import { paletteState } from '../state/palettes.mjs';
// The scene load (lifted from 81:A117 with the shapes 81:8DE2, 81:8D09, 81:8D23,
// 81:8D3D and 81:8DC0, the tile stack interning 81:8E57 with its resets 81:8FC2 and
// 81:8FF0, the layer and wall map clears 81:9022 and 81:902D, the grid blocks
// 81:8EDF with the palette slots 81:8CE0 and cycles 81:801A, and the wall tiles
// 81:940A, and the layer stacks 81:903E; register-level versions in
// proof/system/main-scene-load.mjs and main-scene-layers.mjs). The scene palette reset
// 81:8CB9 comes from game-screen.mjs; here its DMA set-up writes WRAM, as the
// original's with data bank 7E.
//
// A scene record (unpacked to 7F:DA14) gives the backdrop colour, the tileset and the
// shapes: diagonals and rectangles drawn into a grid of tileset blocks. Each drawn
// cell places its block of 2 x 4 tiles into the first layer; each tile becomes a
// tile stack entry (up to three tile ids drawn over each other, shared by all cells
// with the same ids up to a common flip). The two object lists of the record add
// their objects to both layers (81:903E), and the wall tiles take the stacks of the
// second layer apart for the wall map cells.
//
// The scene record is unpacked with the lifted unpacker (80:9F69, src/system/unpack.mjs),
// which leaves its direct page state as the original. Memory and palette writes
// name their destination explicitly without a CPU bank switch or call frame. The
// direct page words the original uses are written as in the original; the Mesen
// oracle compares them.
import { UNPACK_7F, unpackLong } from '../system/unpack.mjs';
import { resetScenePalettes } from './game-screen.mjs';
import {
  DEFINITION_OBJECT_BANK,
  TILESET_BANK,
  paletteCycle,
  paletteCycleRecord,
  sceneCursorByte,
  sceneCursorWord,
  sceneGraphicPointer,
  sceneObjectDefinition,
  sceneStream,
  sceneTileset,
} from '../content/scenes.mjs';
import {
  TILE_FLIP_BITS,
  TILE_H_FLIP,
  TILE_NAME_MASK,
  TILE_PALETTE_BITS,
  TILE_PRIORITY,
} from '../constants/ppu.mjs';
import { WRAM_HIGH_BANK } from '../constants/memory-map.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  BYTE_SIGN,
  HIGH_BYTE_MASK,
  NIBBLE_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';

const NONE = WORD_MASK;
// Two palette cycle slots.
const CYCLE_SLOTS_END = 2;
// Shapes: a word with the grid offset (bit 15 rectangle, bit 14 border or right
// step), then the value byte and the cells (diagonal) or the value, width and rows
// (rectangle). Diagonal steps go one row down and one cell left or right.
const SHAPE_RECTANGLE = WORD_SIGN,
  SHAPE_SECOND_KIND = 0x4000,
  SHAPE_OFFSET_MASK = 0x3ffe,
  STEP_LEFT = SHAPE_GEOMETRY.rowBytes - 2,
  STEP_RIGHT = SHAPE_GEOMETRY.rowBytes + 2,
  GRID_LAST = SHAPE_GEOMETRY.bytes - 1;
// A rectangle border's corner values: above the first cell, the two turns, the end.
const CORNER_ABOVE = 6,
  CORNER_FIRST_TURN = 3,
  CORNER_SECOND_TURN = 2,
  CORNER_END = 4;
// Grid blocks: the drawn rows (below the hidden ones), their first 32 cells; a block
// of 2 x 4 tile words (16 bytes) placed as columns of the layer rows.
const GRID_DRAWN = SHAPE_GEOMETRY.hiddenRows * SHAPE_GEOMETRY.rowBytes,
  GRID_DRAWN_LAST = 0xbbe,
  GRID_RIGHT_HALF = 0x40,
  GRID_CELL_MASK = 0x3f,
  GRID_ROW_MASK = 0xff80,
  GRID_ROW_SHIFT = 2,
  BLOCK_SHIFT = 4,
  PALETTE_BITS_SHIFT_AFTER_SWAP = 2,
  BLOCK_ROWS = 4,
  BLOCK_DESTINATIONS = [0, 1].flatMap((column) =>
    Array.from({ length: BLOCK_ROWS }, (_, row) => row * SCENE_GEOMETRY.layerRowBytes + 2 * column),
  );
const TILE_STACK_HASH_MASK = BYTE_MASK;
// Wall tiles: each wall map word holds four cells of three tile words.
const WALL_CELL_TILES = SCENE_GEOMETRY.wallCellBytes / 2,
  WALL_WORD_LAYER_BYTES = 2 * SCENE_GEOMETRY.wallWordCells;

// An optional observer of the scene load for the read-only audit
// tools/scene-shape-audit.mjs (null in play): gridWrite(offset, value) for each shape
// cell written after the grid clear, intern(freeBefore, freeAfter, stack) for each tile
// stack interning, highReset() before the free stack turns ascending (81:8FF0), and
// before(phase) and after(phase) around the grid blocks ('grid-blocks', 81:8EDF), each
// object list ('objects', 81:903E, DP 3E names the layer) and the wall tiles
// ('wall-tiles', 81:940A).
let observer = null;
export function observeSceneLoad(next) {
  const previous = observer;
  observer = next;
  return previous;
}
function phase(name, run) {
  observer?.before?.(name);
  run();
  observer?.after?.(name);
}

// --- Shapes (81:8DE2) ---

const setCell = (wram, x, value) => {
  sceneBuildingState(wram).writeGrid(x, value);
  observer?.gridWrite?.(x, value & WORD_MASK);
};
// Write the shape value into DP 26 + 1 cells from x along a diagonal step (81:8D09
// left, 81:8D23 right); cells past the grid are skipped. Returns the cell after.
function diagonal(wram, x, step) {
  const state = sceneBuildingState(wram);
  if (state.shape.cells & WORD_SIGN) return x;
  do {
    if (x < GRID_LAST) setCell(wram, x, state.shape.value);
    x = (x + step) & WORD_MASK;
    state.shape.cells = state.shape.cells - 1;
  } while (!(state.shape.cells & WORD_SIGN));
  return x;
}
// A corner value at x when it lies in the grid.
function corner(wram, x, value) {
  if (x < GRID_LAST) setCell(wram, x, value);
}
// The border of a rectangle from x (81:8D3D): its edges take the values v+1 to v+4,
// its corners the edge value plus 6, 3, 2 and 4. The shape value is kept.
function drawRectangleBorder(wram, start) {
  const state = sceneBuildingState(wram);
  const value = state.shape.value,
    width = state.shape.width,
    rows = state.shape.rows,
    edge = () => {
      state.shape.value = state.shape.value + 1;
      return state.shape.value;
    };
  const first = edge();
  if (start >= SHAPE_GEOMETRY.rowBytes)
    setCell(wram, start - SHAPE_GEOMETRY.rowBytes, first + CORNER_ABOVE);
  state.shape.cells = width - 1;
  let x = diagonal(wram, (start - 2) & WORD_MASK, STEP_LEFT);
  corner(wram, x, edge() + CORNER_FIRST_TURN);
  x = (x + STEP_RIGHT) & WORD_MASK;
  state.shape.cells = rows - 1;
  diagonal(wram, x, STEP_RIGHT);
  state.shape.value = state.shape.value + 1;
  state.shape.cells = rows - 1;
  x = diagonal(wram, (start + 2) & WORD_MASK, STEP_RIGHT);
  corner(wram, x, edge() + CORNER_SECOND_TURN);
  x = (x + STEP_LEFT) & WORD_MASK;
  state.shape.cells = width - 1;
  x = diagonal(wram, x, STEP_LEFT);
  corner(wram, x, state.shape.value + CORNER_END);
  state.shape.value = value;
}
// The fill of a rectangle from x (81:8DC0): two left diagonals per row, the second
// one row lower and one cell shorter.
function fillRectangle(wram, x) {
  const state = sceneBuildingState(wram);
  for (;;) {
    state.shape.cells = state.shape.width;
    diagonal(wram, x, STEP_LEFT);
    state.shape.rows = state.shape.rows - 1;
    if (state.shape.rows & WORD_SIGN) return;
    state.shape.cells = state.shape.width - 1;
    x = (x + SHAPE_GEOMETRY.rowBytes) & WORD_MASK;
    diagonal(wram, x, STEP_LEFT);
    x = (x + 2) & WORD_MASK;
  }
}
// Clear the grid and draw the record's shapes (81:8DE2); the record pointer moves on.
export function drawSceneShapes(mem, wram, shapes) {
  const state = sceneBuildingState(wram);
  for (let x = SHAPE_GEOMETRY.bytes - 2; x >= 0; x -= 2) state.writeGrid(x, 0);
  if (!state.count) return;
  const byte = (y) => sceneCursorByte(mem, state.record.address, y),
    wordAt = (y) => sceneCursorWord(mem, state.record.address, y);
  let y = 0,
    index = 0;
  do {
    const source = shapes?.[index++],
      shape = source ? sceneShapeWord(source) : wordAt(y);
    y += 2;
    state.scratch = shape;
    const x = shape & SHAPE_OFFSET_MASK,
      second = (shape & SHAPE_SECOND_KIND) !== 0;
    if (shape & SHAPE_RECTANGLE) {
      state.shape.value = source?.value ?? byte(y);
      y += 1;
      const size = source ? source.width | (source.height << BYTE_BITS) : wordAt(y);
      y += 2;
      state.shape.width = size & BYTE_MASK;
      state.shape.rows = size >>> BYTE_BITS;
      if (second) drawRectangleBorder(wram, x);
      fillRectangle(wram, x);
    } else {
      const v = source ? source.value | (source.length << BYTE_BITS) : wordAt(y);
      y += 2;
      state.shape.value = v & BYTE_MASK;
      state.shape.cells = v >>> BYTE_BITS;
      diagonal(wram, x, second ? STEP_RIGHT : STEP_LEFT);
    }
    state.count = state.count - 1;
  } while (state.count);
  state.record.offset = y + state.record.offset;
}

// --- Tile stacks (81:8E57, 81:8FC2, 81:8FF0) ---

// The tile stack entry of the ids in DP 1A, 1C and 1E (81:8E57): an entry with the
// same ids up to one common flip is used once more, otherwise a free entry is taken
// and hashed in. Returns the entry number with the common flip bits.
export function internTileStack(wram) {
  const tiles = tileStacksState(wram);
  if (!observer?.intern) return internStack(wram);
  const before = tiles.freeOffset,
    stack = internStack(wram);
  observer.intern(before, tiles.freeOffset, stack);
  return stack;
}
function internStack(wram) {
  const tiles = tileStacksState(wram);
  const state = sceneBuildingState(wram);
  const first = tiles.first,
    second = tiles.second,
    third = tiles.third,
    sum = first + second,
    head = 2 * ((sum + third + (sum > WORD_MASK ? 1 : 0)) & TILE_STACK_HASH_MASK);
  for (let y = tiles.readHead(head); !(y & WORD_SIGN);) {
    // Equal when all three ids agree apart from one common flip; a second id of zero
    // on both sides ends the comparison.
    const flip = tiles.entry(y).first ^ first;
    state.scratch = flip;
    let equal = !(flip & ~TILE_FLIP_BITS & WORD_MASK);
    if (equal && tiles.entry(y).second | second) {
      equal = (tiles.entry(y).second ^ second) === flip;
      if (equal && tiles.entry(y).third | third) equal = (tiles.entry(y).third ^ third) === flip;
    }
    if (equal) {
      tiles.entry(y).uses = tiles.entry(y).uses + 1;
      return (y >>> 1) | flip;
    }
    y = tiles.entry(y).next;
  }
  const free = tiles.freeOffset,
    y = tiles.readFree(free);
  tiles.freeOffset = free - 2;
  tiles.entry(y).uses = 0;
  tiles.entry(y).previous = head | WORD_SIGN;
  tiles.entry(y).first = first;
  tiles.entry(y).second = second;
  tiles.entry(y).third = third;
  tiles.entry(y).next = tiles.readHead(head);
  tiles.writeHead(head, y);
  tiles.entry(tiles.entry(y).next).previous = y;
  return y >>> 1;
}
// Entry 0 ends the free stack; the chains are emptied and the empty stack (0, 0, 0)
// is interned first.
function resetIntern(wram) {
  const tiles = tileStacksState(wram);
  tiles.writeFree(TILE_STACK_LAYOUT.lastOffset, 0);
  for (let x = TILE_STACK_LAYOUT.lastBucket; x >= 0; x -= 2) tiles.writeHead(x, NONE);
  tiles.first = 0;
  tiles.second = 0;
  tiles.third = 0;
  internTileStack(wram);
}
// Free all tile stack entries, the free stack in descending order (81:8FC2).
function resetTileStacks(wram) {
  const tiles = tileStacksState(wram);
  tiles.freeOffset = TILE_STACK_LAYOUT.lastOffset;
  for (let x = TILE_STACK_LAYOUT.lastOffset; x !== 0; x -= 2) {
    tiles.writeFree(x - 2, x);
    tiles.entry(x).uses = NONE;
  }
  tiles.entry(0).uses = NONE;
  resetIntern(wram);
}
// The free stack in ascending order, the uses kept but entry 0's (81:8FF0).
function resetTileStacksAscending(wram) {
  const tiles = tileStacksState(wram);
  observer?.highReset?.();
  tiles.freeOffset = TILE_STACK_LAYOUT.lastOffset;
  for (let x = TILE_STACK_LAYOUT.lastOffset, n = 2; x !== 0; x -= 2, n += 2)
    tiles.writeFree(x - 2, n);
  tiles.entry(0).uses = NONE;
  resetIntern(wram);
}

// --- Layers, wall map, grid blocks and wall tiles ---

// Clear both tile layers (81:9022).
function clearSceneLayers(wram) {
  sceneBuildingState(wram).clearLayers();
}
// Empty the wall map (81:902D).
function clearWallMap(wram) {
  const state = sceneBuildingState(wram);
  state.draw.wallNext = 0;
  sceneBuildingState(wram).clearWallMap();
}
// Look palette up in the palette cycles (81:801A): a hit fills the next of the two
// cycle slots for scene palette slot.
function addPaletteCycle(mem, wram, palette, slot) {
  const state = paletteState(wram);
  const record = paletteCycleRecord(mem, palette);
  if (record === undefined) return;
  state.cycleRecord = record;
  const end = state.cycleCount;
  if (end === CYCLE_SLOTS_END) return;
  const target = state.cycle(end),
    cycle = paletteCycle(mem, record);
  target.direction = ((slot << NIBBLE_BITS) | cycle.direction) & WORD_MASK;
  target.bytes = cycle.bytes;
  target.step = cycle.step;
  target.count = cycle.count;
  target.table = cycle.colours;
  state.cycleCount = end + 1;
}
// The scene palette slot of palette (81:8CE0); a palette seen first gets the next slot
// and is looked up in the palette cycles.
function scenePaletteSlot(mem, wram, palette) {
  const state = paletteState(wram),
    offset = (palette << 1) & WORD_MASK,
    slot = state.readSceneSlot(offset);
  if (!(slot & WORD_SIGN)) return slot;
  const count = (state.sceneCount + 1) & WORD_MASK;
  state.writeSceneSlot(offset, count);
  state.sceneCount = count;
  const index = ((palette << 1) & WORD_MASK) >>> 1;
  state.writeSceneList((count << 1) & WORD_MASK, index);
  addPaletteCycle(mem, wram, index, count);
  return state.sceneCount;
}
// Place the tileset block of every drawn grid cell into the first layer (81:8EDF): the
// first 32 cells of each drawn row, from the last.
function placeGridBlocks(mem, wram) {
  const tiles = tileStacksState(wram);
  const state = sceneBuildingState(wram);
  const grid = GRID_DRAWN,
    content = publishedTileset(mem, state),
    blocks = tilesetAddress(mem, state.blocks, 'blocks'),
    attributes = tilesetAddress(mem, state.attributes, 'attributes');
  for (let x = GRID_DRAWN_LAST; ;) {
    const block = state.readGrid(grid + x);
    if (block) {
      state.draw.gridOffset = x;
      const source = content?.blocks[block],
        attribute = source?.attribute ?? sceneCursorByte(mem, attributes, block),
        slot = scenePaletteSlot(mem, wram, attribute);
      // The slot's bytes swapped, times 4: the palette bits of a tile word.
      const swapped = ((slot & BYTE_MASK) << BYTE_BITS) | (slot >>> BYTE_BITS);
      state.draw.paletteBits = swapped << PALETTE_BITS_SHIFT_AFTER_SWAP;
      let y = (block << BLOCK_SHIFT) & WORD_MASK;
      const offset = state.draw.gridOffset,
        column = (offset & GRID_CELL_MASK) << 1;
      state.scratch = column;
      state.draw.layerOffset = ((offset & GRID_ROW_MASK) << GRID_ROW_SHIFT) | column;
      BLOCK_DESTINATIONS.forEach((destination, n) => {
        if (n) y = (y + 2) & WORD_MASK;
        const tile = source?.words[n] ?? sceneCursorWord(mem, blocks, y);
        if (!tile) return;
        tiles.first = tile;
        const stack = internTileStack(wram);
        state.low.write(destination + state.draw.layerOffset, stack | state.draw.paletteBits);
      });
      x = state.draw.gridOffset;
    }
    x -= 2;
    if (x < 0) return;
    x &= ~GRID_RIGHT_HALF;
  }
}
// The wall tiles of every wall map cell (81:940A): from the second layer the tile
// itself and, as new single stacks, the second and third id of its stack (with its
// flip).
function buildWallTiles(wram) {
  const state = sceneBuildingState(wram);
  const tiles = tileStacksState(wram);

  tiles.third = 0;
  let y = SCENE_GEOMETRY.layerBytes - 2;
  for (let x = SCENE_GEOMETRY.wallMapBytes - 2; x >= 0; x -= 2) {
    const record = state.walls.map.read(x);
    if (record & WORD_SIGN) {
      y = (y - WALL_WORD_LAYER_BYTES) & WORD_MASK;
      continue;
    }
    let cell =
      (record + (SCENE_GEOMETRY.wallWordCells - 1) * SCENE_GEOMETRY.wallCellBytes) & WORD_MASK;
    state.draw.wallCells = SCENE_GEOMETRY.wallWordCells;
    for (;;) {
      const tile = state.high.read(y);
      if (tile) {
        state.walls.tiles.write(cell, tile & (TILE_FLIP_BITS | TILE_NAME_MASK));
        const flip = tile & TILE_FLIP_BITS;
        state.draw.flip = flip;
        const stack = (tile & TILE_NAME_MASK) << 1,
          second = tiles.entry(stack).second;
        if (second) {
          tiles.first = second ^ flip;
          const third = tiles.entry(stack).third;
          tiles.second = third ? third ^ flip : 0;
          state.walls.tiles.write(cell + 2, internTileStack(wram));
          const next = tiles.second;
          if (next) {
            tiles.first = next;
            tiles.second = 0;
            state.walls.tiles.write(cell + (WALL_CELL_TILES - 1) * 2, internTileStack(wram));
          }
        }
      } else state.walls.tiles.write(cell, tile);
      y = (y - 2) & WORD_MASK;
      state.draw.wallCells = state.draw.wallCells - 1;
      if (!state.draw.wallCells) break;
      cell = (cell - SCENE_GEOMETRY.wallCellBytes) & WORD_MASK;
    }
  }
}

// --- Layer stacks (81:903E) ---

// Object definitions (src/data/object-types.mjs): the part count byte, the screen
// position word for an unflipped and a flipped object, the depth word, then 5 bytes
// per part (graphic word: number * 3 in bits 0-14, bit 15 flips; cell byte; row byte;
// depth byte). Bits 0-12 of the object word, doubled, index the type table; bits 13
// and 14 set the high byte of x and y.
const HEADER_POSITION = 1,
  HEADER_POSITION_FLIPPED = 3,
  HEADER_DEPTH = 5,
  HEADER_BYTES = 8,
  SCENE_OBJECT_BYTES = 5,
  DEFINITION_PART_BYTES = 5,
  GRAPHIC_INDEX_MASK = WORD_SIGN - 1,
  OBJECT_X_HIGH = WORD_SIGN >>> 1,
  OBJECT_FLIPPED_ROWS = WORD_SIGN >>> 1,
  Z_SHIFT = 3,
  XY_SHIFT = 2;
// A graphic: rows in bits 0-3 and cells per row in bits 4-7 of byte 0; byte 1: bit 7
// one depth byte per row (else one per cell), bits 0-6 the palette; then per cell an
// optional depth byte and a tile word.
const GRAPHIC_ROWS_MASK = 0xf,
  GRAPHIC_CELLS_MASK = 0xf0,
  GRAPHIC_PALETTE_MASK = BYTE_SIGN - 1,
  DEPTH_PER_ROW = 0x7ffe;
// Layer position: row = (0300 - depth - 8 z) / 8 (13 bits, signed, times 2), column =
// (y - x + 0280) / 8 in the high byte. A cell is drawn for rows 20 to 7F and columns
// without bit 7; layer offset = row * 80 + column * 2 - 1000. Four layer cells share a
// wall map word, whose record holds three heights per cell.
const PROJECTION_ROW_BASE = 0x300,
  PROJECTION_COLUMN_BASE = 0x280,
  SHIFT_3 = 3,
  SHIFT_3_SIGN_BIT = 0x1000,
  SHIFT_3_SIGN_BITS = 0xe000,
  ROW_STEP = 0x100,
  CELL_FIRST_ROW = 0x2000,
  CELL_ROW_END = 0x8000,
  CELL_COLUMN_MASK = BYTE_SIGN - 1,
  LAYER_ORIGIN = 0x1000,
  WALL_WORD_MASK = 0xfff8,
  WALL_INDEX_SHIFT = 2,
  WALL_CELL_INDEX_MASK = 2 * (SCENE_GEOMETRY.wallWordCells - 1),
  WALL_WORD_RECORD_BYTES = SCENE_GEOMETRY.wallWordCells * SCENE_GEOMETRY.wallCellBytes,
  STACK_WORDS = 3,
  STACK_BYTES = 2 * STACK_WORDS,
  STACK_LAST = 2 * (STACK_WORDS - 1);

const swapBytes = (value) => ((value & BYTE_MASK) << BYTE_BITS) | (value >>> BYTE_BITS);
// Release the stack entry of a tile taken from the layer: an unused entry leaves its
// hash chain and returns to the free stack.
function releaseTileStack(wram, tile) {
  const tiles = tileStacksState(wram);
  const entry = (tile & TILE_NAME_MASK) << 1,
    uses = (tiles.entry(entry).uses - 1) & WORD_MASK;
  tiles.entry(entry).uses = uses;
  if (!(uses & WORD_SIGN)) return;
  const free = (tiles.freeOffset + 2) & WORD_MASK;
  tiles.writeFree(free, entry);
  tiles.freeOffset = free;
  const next = tiles.entry(entry).next,
    previous = tiles.entry(entry).previous;
  // A chain head's previous word is its bucket offset | 8000.
  if (previous & WORD_SIGN) tiles.writeHead(previous - WORD_SIGN, next);
  else tiles.entry(previous).next = next;
  if (!(next & WORD_SIGN)) tiles.entry(next).previous = previous;
}
// The wall cell record of a layer offset (in DP 56): a wall map word holds four cell
// records; a new word takes the next four, whose first heights start empty.
function wallCellRecord(wram, offset) {
  const state = sceneBuildingState(wram);
  const map = (offset & WALL_WORD_MASK) >>> WALL_INDEX_SHIFT;
  state.scratch = offset & WALL_CELL_INDEX_MASK;
  state.draw.cellRecord = STACK_WORDS * state.scratch;
  let record = state.walls.map.read(map),
    carry = 0;
  if (record & WORD_SIGN) {
    record = state.draw.wallNext;
    state.walls.map.write(map, record);
    const next = record + WALL_WORD_RECORD_BYTES;
    carry = next > WORD_MASK ? 1 : 0;
    state.draw.wallNext = next;
    for (let n = 0; n < SCENE_GEOMETRY.wallWordCells; n++)
      state.walls.heights.write(n * SCENE_GEOMETRY.wallCellBytes + record, NONE);
  }
  state.draw.cellRecord = record + state.draw.cellRecord + carry;
}
// The tile stack of the old tile at the cell into DP 1A-1E, its depth slot found among
// the cell's heights and the new tile placed there (part of 81:903E). Returns the byte
// offset of the new tile in DP 1A-1E, or -1 when the stack has no room in front.
function placeInStack(wram, old) {
  const tiles = tileStacksState(wram);
  const state = sceneBuildingState(wram);
  const depth = state.draw.cellDepth,
    base = state.draw.cellRecord,
    stack = (old & TILE_NAME_MASK) << 1,
    flip = old & TILE_FLIP_BITS;
  state.draw.tilePalette = old & TILE_PALETTE_BITS;
  if (flip) state.scratch = flip;
  tiles.first = tiles.entry(stack).first ^ flip;
  let x = base,
    y;
  const second = tiles.entry(stack).second,
    third = second ? tiles.entry(stack).third : 0;
  tiles.second = second ? second ^ flip : 0;
  tiles.third = third ? third ^ flip : 0;
  if (!second) y = 1;
  else if (!third) y = 2;
  else y = STACK_WORDS;
  state.draw.stackFull = y === STACK_WORDS ? STACK_WORDS : 0;
  // Step through the stored heights while the cell depth lies below them.
  while (depth < state.walls.heights.read(x)) {
    x = (x + 2) & WORD_MASK;
    if (!--y) {
      state.draw.tilePalette = state.draw.palette;
      break;
    }
  }
  const height = (at) => state.walls.heights.read(at),
    setHeight = (at, value) => state.walls.heights.write(at, value),
    copyTile = (to, from) => {
      tiles[to] = tiles[from];
    };
  if (state.draw.stackFull) {
    // A full stack drops its front tile to make room behind.
    if (y === STACK_WORDS) return [-1, x];
    x = (x - 2) & WORD_MASK;
    if (y === 1) {
      copyTile('first', 'second');
      setHeight(x - 2, height(x));
    } else if (y !== 2) {
      copyTile('first', 'second');
      copyTile('second', 'third');
      setHeight(x - 2 * 2, height(x - 2));
      setHeight(x - 2, height(x));
      state.draw.tilePalette = state.draw.palette;
    }
    return [(x - base) & WORD_MASK, x];
  }
  const at = (x - base) & WORD_MASK;
  if (at >= STACK_BYTES) return [-1, x];
  if (at === STACK_LAST) state.draw.tilePalette = state.draw.palette;
  else if (!at) {
    setHeight(x + 2 * 2, height(x + 2));
    setHeight(x + 2, height(x));
    copyTile('third', 'second');
    copyTile('second', 'first');
  } else {
    setHeight(x + 2, height(x));
    copyTile('third', 'second');
  }
  return [at, x];
}
// Put the tile in DP 4D at the cell in DP 38 into the layer (part of 81:903E): it joins
// the stack of the tile already there at its depth, as long as the stack has room.
function drawLayerCell(wram) {
  const tiles = tileStacksState(wram);
  const state = sceneBuildingState(wram);
  const cell = state.draw.cell;
  state.scratch = (cell & HIGH_BYTE_MASK) >>> 1;
  const offset = (((cell & CELL_COLUMN_MASK) | state.scratch) - LAYER_ORIGIN) & WORD_MASK;
  state.draw.layerCell = offset;
  wallCellRecord(wram, offset);
  const layer = state.layer(state.draw.layerBase),
    old = layer.read(offset);
  state.draw.oldTile = old;
  let at = 0,
    x = state.draw.cellRecord;
  if (!old) {
    tiles.second = 0;
    tiles.third = 0;
    state.walls.heights.write(2 + x, NONE);
    state.draw.tilePalette = state.draw.palette;
  } else {
    [at, x] = placeInStack(wram, old);
    if (at < 0) return;
  }
  state.walls.heights.write(x, state.draw.cellDepth);
  tiles.writePending(at, state.draw.tile);
  if (old) releaseTileStack(wram, old);
  const stack = internTileStack(wram);
  layer.write(state.draw.layerCell, stack | state.draw.tilePalette | state.draw.layerBits);
}
// Draw the graphic of one object part (DP 14) from its cell (DP 38) on, row by row.
function drawGraphic(mem, wram) {
  const state = sceneBuildingState(wram);
  const content = publishedGraphic(mem, state.graphic.address),
    graphic = (y) => sceneCursorWord(mem, graphicAddress(mem, state.graphic.address), y),
    mode = () => state.draw.graphicDepthMode;
  state.draw.rowsLeft = content ? content.rows - 1 : graphic(0) & GRAPHIC_ROWS_MASK;
  const cells = content ? content.columns - 1 : (graphic(0) & GRAPHIC_CELLS_MASK) >>> NIBBLE_BITS;
  state.draw.rowCells = cells;
  state.draw.cellsLeft = cells;
  state.draw.graphicDepthMode = (content ? content.rowDepth : graphic(1) & BYTE_SIGN)
    ? DEPTH_PER_ROW
    : 0;
  const slot = scenePaletteSlot(mem, wram, content?.attribute ?? graphic(1) & GRAPHIC_PALETTE_MASK);
  state.draw.palette = swapBytes(slot) << PALETTE_BITS_SHIFT_AFTER_SWAP;
  let y = 2,
    cellIndex = 0;
  for (;;) {
    const sourceIndex = cellIndex++;
    // A depth byte for each cell, or for the first cell of each row.
    state.draw.graphicDepthMode = mode() + 1;
    const depthByte = !(mode() & WORD_SIGN);
    if (depthByte) {
      const depth =
        content && (!content.rowDepth || sourceIndex % content.columns === 0)
          ? content.depths[content.rowDepth ? sourceIndex / content.columns : sourceIndex]
          : undefined;
      state.draw.cellDepth = (depth ?? graphic(y) & BYTE_MASK) + state.draw.partDepth;
    }
    const cell = state.draw.cell,
      clipped = cell < CELL_FIRST_ROW || cell >= CELL_ROW_END || cell & BYTE_SIGN;
    if (depthByte) y++;
    const tile = clipped ? 0 : (content?.tiles[sourceIndex] ?? graphic(y));
    y += 2;
    state.draw.readOffset = y;
    if (tile) {
      state.draw.tile = tile ^ state.draw.partFlip;
      drawLayerCell(wram);
    }
    state.draw.cellsLeft = state.draw.cellsLeft - 1;
    if (!(state.draw.cellsLeft & WORD_SIGN)) {
      state.draw.cell = state.draw.cell + 2;
      y = state.draw.readOffset;
      continue;
    }
    if ((mode() + 1) & WORD_SIGN) state.draw.graphicDepthMode = DEPTH_PER_ROW;
    state.draw.rowsLeft = state.draw.rowsLeft - 1;
    if (state.draw.rowsLeft & WORD_SIGN) return;
    state.draw.cellsLeft = state.draw.rowCells;
    const start = state.draw.rowStart,
      next = state.draw.partFlip ? start - ROW_STEP : start + ROW_STEP;
    state.draw.rowStart = next;
    state.draw.cell = next;
    y = state.draw.readOffset;
  }
}
// The objects of one object list (DP 0E, DP 17 of them) into the layer DP 5C with the
// bits DP 65 (81:903E): each part's graphic is drawn cell by cell into the layer's tile
// stacks. The record pointer moves on.
function buildLayerTileStacks(mem, wram, objects) {
  const state = sceneBuildingState(wram);
  const record = (y) => sceneCursorWord(mem, state.record.address, y),
    definition = (y) => sceneCursorWord(mem, definitionAddress(mem, state.definition), y);
  state.definition.bank = DEFINITION_OBJECT_BANK;
  let y = 0;
  do {
    const source = objects?.[y / SCENE_OBJECT_BYTES],
      object = source ? scenePlacementWord(source) : record(y),
      doubled = (object << 1) & WORD_MASK;
    state.draw.objectWord = doubled;
    y += 2;
    state.definition.offset = sceneObjectDefinition(mem, doubled);
    const content = sceneDefinition(mem, state.definition.offset);
    state.draw.objectFlip = object & WORD_SIGN ? TILE_H_FLIP : 0;
    state.draw.y = doubled & WORD_SIGN ? HIGH_BYTE_MASK : 0;
    state.draw.x = doubled & OBJECT_X_HIGH ? HIGH_BYTE_MASK : 0;
    let z = (source?.z ?? record(y)) & BYTE_MASK;
    if (z & BYTE_SIGN) z |= HIGH_BYTE_MASK;
    state.draw.z = z << Z_SHIFT;
    y++;
    for (const axis of ['x', 'y']) {
      state.draw[axis] =
        (((source?.[axis] ?? record(y)) & BYTE_MASK) | state.draw[axis]) << XY_SHIFT;
      y++;
    }
    const objectEnd = y;
    // The layer position from the depth (x + y) / 2 and the height.
    state.draw.depth = ((state.draw.x + state.draw.y) & WORD_MASK) >>> 1;
    let row = ((PROJECTION_ROW_BASE - state.draw.depth - state.draw.z) & WORD_MASK) >>> SHIFT_3;
    if (row & SHIFT_3_SIGN_BIT) row |= SHIFT_3_SIGN_BITS;
    state.draw.position = row << 1;
    const column = ((state.draw.y - state.draw.x + PROJECTION_COLUMN_BASE) & WORD_MASK) >>> SHIFT_3;
    state.draw.position = swapBytes(column) + state.draw.position;
    const position = state.draw.objectFlip ? HEADER_POSITION_FLIPPED : HEADER_POSITION;
    state.draw.position =
      (content ? content.positions[state.draw.objectFlip ? 1 : 0] : definition(position)) +
      state.draw.position;
    state.draw.depth =
      (content ? content.positions[2] : definition(HEADER_DEPTH)) + state.draw.depth;
    const parts = content?.parts.length ?? definition(0) & BYTE_MASK;
    if (parts) {
      state.draw.parts = parts;
      let p = HEADER_BYTES;
      do {
        const partRecord = content?.parts[(p - HEADER_BYTES) / DEFINITION_PART_BYTES],
          part = partRecord
            ? partRecord.graphic | (partRecord.flip ? WORD_SIGN : 0)
            : definition(p),
          index = (((part << 1) & WORD_MASK) + part) & GRAPHIC_INDEX_MASK;
        p += 2;
        [state.graphic.bank, state.graphic.offset] = sceneGraphicPointer(mem, index);
        state.draw.partFlip = (part & WORD_SIGN ? TILE_H_FLIP : 0) ^ state.draw.objectFlip;
        const place = partRecord
          ? partRecord.column | (partRecord.row << BYTE_BITS)
          : definition(p);
        state.draw.cell = (place & BYTE_MASK) + state.draw.position;
        const rows = place & HIGH_BYTE_MASK;
        p += 2;
        // A flipped object steps its parts' rows up instead of down.
        if (state.draw.objectFlip & OBJECT_FLIPPED_ROWS) {
          state.scratch = rows;
          state.draw.cell = state.draw.cell - rows;
        } else state.draw.cell = rows + state.draw.cell;
        state.draw.rowStart = state.draw.cell;
        const depth = (partRecord?.depth ?? definition(p) & BYTE_MASK) + state.draw.depth;
        p++;
        state.draw.partDepth = depth;
        state.draw.cellDepth = depth;
        drawGraphic(mem, wram);
        state.draw.parts = state.draw.parts - 1;
      } while (state.draw.parts);
    }
    y = objectEnd;
    state.count = state.count - 1;
  } while (state.count);
  state.record.offset = y + state.record.offset;
}

// --- The scene load (81:A117) ---

// Load scene (81:A117) directly. Every helper receives memory explicitly, and the
// original data-bank-7E palette channel bytes go to WRAM (resetScenePalettes).
export function* loadSceneSequence(h, scene) {
  const mem = h.a.mem,
    { wram } = mem,
    state = sceneBuildingState(wram);
  const content =
    Number.isInteger(scene) && scene >= 0 ? mem.gameContent?.sceneRows?.[scene] : undefined;
  const nextByte = (decoded) => {
    const value = decoded ?? sceneCursorByte(mem, state.record.address, 0);
    state.record.offset = state.record.offset + 1;
    return value;
  };
  yield () => {
    state.scratch = scene;
    const stream = sceneStream(mem, scene);
    state.record.bank = WRAM_HIGH_BANK;
    state.objects.bank = WRAM_HIGH_BANK;
    state.record.offset = SCENE_RECORD_START;
    unpackLong(mem, stream.offset, stream.bankWord, SCENE_RECORD_START, UNPACK_7F);
    state.content = content;
  };
  yield () => {
    state.backdrop = content?.backdrop ?? sceneCursorWord(mem, state.record.address, 0);
    state.record.offset = state.record.offset + 2;
    const tileset = nextByte(content?.tileset) << 1;
    state.blocks.bankWord = TILESET_BANK;
    state.attributes.bankWord = TILESET_BANK;
    [state.blocks.offset, state.attributes.offset] = sceneTileset(mem, tileset);
    state.count = nextByte(content?.shapes.length);
    drawSceneShapes(mem, wram, content?.shapes);
    resetTileStacks(wram);
    // The original runs 81:8CB9 with data bank 7E: its DMA channel set-up lands in
    // WRAM at the register addresses (7E:4340 and 7E:4341), not in the hardware.
    resetScenePalettes(wram);
    clearSceneLayers(wram);
    phase('grid-blocks', () => placeGridBlocks(mem, wram));
    clearWallMap(wram);
    // The object list cursor: the first list's index from 1 with loaded content, else
    // its address in the unpacked record (collision-grid.mjs).
    state.objects.offset = content ? 1 : state.record.offset;
  };
  // The two object lists: the first into the low layer, the second (with the free
  // stack in ascending order) into the high layer with priority.
  yield () => {
    let count = nextByte(content?.lists[0].entries.length);
    if (count) {
      state.count = count;
      state.selectLayer('low');
      state.draw.layerBits = 0;
      phase('objects', () => buildLayerTileStacks(mem, wram, content?.lists[0].entries));
      clearWallMap(wram);
    }
    count = nextByte(content?.lists[1].entries.length);
    if (count) {
      state.count = count;
      state.selectLayer('high');
      state.draw.layerBits = TILE_PRIORITY;
      resetTileStacksAscending(wram);
      phase('objects', () => buildLayerTileStacks(mem, wram, content?.lists[1].entries));
    }
    phase('wall-tiles', () => buildWallTiles(wram));
  };
}
