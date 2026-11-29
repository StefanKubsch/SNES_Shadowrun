// Project an object picture, resolve covering walls and enter its visible parts.
// Encoded pictures and sprite presentation retain their existing adapters.
import { paletteSlotInPlace } from './palette-slots.mjs';
import { objectSpriteState, SPRITE_FLAGS, OCCLUSION_LAYOUT } from '../state/object-sprites.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_FLIP_MASK,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  OAM_NAME_HIGH,
  OAM_PRIORITY_2,
  OAM_PRIORITY_3,
  OAM_Y_BYTE,
} from '../constants/ppu.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  BYTE_SIGN,
  HEX_RADIX,
  LONG_MASK,
  NIBBLE_BITS,
  NIBBLE_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { lowObjectWord, setLowObjectWord } from '../state/objects.mjs';

// The picture: banks 9B and 9C, the size byte and the parts; an empty part.
const PICTURE_BANK = 0x9b,
  HIGH_PICTURE = WORD_SIGN,
  PICTURE_SIZE = 2,
  PICTURE_PARTS = 3,
  ROWS_MASK = 0xf0,
  PART_EMPTY = 0x20;
// The projection bases, the visible area (positions from -8 count), the cell and part
// sizes in pixels.
const ROW_BASE = 0xc00,
  COLUMN_BASE = 0x600,
  QUARTER_SHIFT = 2,
  VISIBLE_HEIGHT = 0xd8,
  VISIBLE_WIDTH = 0xf8,
  EDGE_MIN = 0xfff8,
  CELL_SIZE = 8,
  PART_SIZE = 0x10,
  // The picture's pixel rows to rows of 8x8 cells.
  CELL_ROW_SHIFT = 3,
  // The OAM entry's attribute byte follows the tile name.
  OAM_ATTRIBUTE_BYTE = OAM_NAME_BYTE + 1;
// The map walk: the cell alignment, the map word's rows and cell index bits, a column of
// map words, the cell rows of a map word (times four).
const CELL_ALIGN = 0xfff8,
  CELL_OFFSET_MASK = 7,
  MAP_WORD_ROWS = 0xffe0,
  MAP_CELL_INDEX = 0x18,
  MAP_COLUMN_BYTES = 0x20,
  SIGN_NIBBLE = 0xf000,
  CELL_BYTE_SHIFT = 2,
  WORD_CELL_BYTES = OCCLUSION_LAYOUT.wordCells << CELL_BYTE_SHIFT,
  // The heights and tiles of a cell's three walls.
  WALL_LAYERS = 3;
// The occlusion grids: a part covers two cells down (four bytes) and two columns across.
const PART_CELL_BYTES = 4,
  PART_COLUMN_BYTES = 2 * OCCLUSION_LAYOUT.columnBytes;
// The high table bytes: X bit 8 of a part (ORA) and the small size of a wall sprite (AND).
const HIGH_X_BITS = 0x80b85e,
  SMALL_SPRITE_BITS = 0x80b18a;
// The occlusion grids by alignment: A (neither column nor row aligned), B (row aligned),
// C (column aligned), D (both). The cells tested (byte offsets of 1872 and 1A72), and
// the steps between the wall sprites: a cell's sprite, the hidden flag, the first and
// the next row down, the next column (saving the column), back to the top row, right.
// Grid steps retain the original ordering of wall sprites and cell updates.
const GRIDS = {
  A: {
    checks: [0, 2, 4, 0x20, 0x22, 0x24, 0x40, 0x42, 0x44],
    steps: [
      'c0',
      'hide',
      'first',
      'c2',
      'down',
      'c4',
      'next',
      'c20',
      'down',
      'c22',
      'down',
      'c24',
      'top',
      'right',
      'c40',
      'down',
      'c42',
      'down',
      'c44',
      'top',
    ],
  },
  B: {
    checks: [0, 2, 0x20, 0x22, 0x40, 0x42],
    steps: [
      'c0',
      'hide',
      'first',
      'c2',
      'next',
      'c20',
      'down',
      'c22',
      'top',
      'right',
      'c40',
      'down',
      'c42',
      'top',
    ],
  },
  C: {
    checks: [0, 2, 4, 0x20, 0x22, 0x24],
    steps: [
      'c0',
      'hide',
      'first',
      'c2',
      'down',
      'c4',
      'next',
      'c20',
      'down',
      'c22',
      'down',
      'c24',
      'top',
    ],
  },
  D: {
    checks: [0, 2, 0x20, 0x22],
    steps: ['c0', 'hide', 'first', 'c2', 'nextOnly', 'c22', 'top', 'c20'],
  },
};
const longByte = (mem, at) => mem.read8(at & LONG_MASK);
const longWord = (mem, at) => longByte(mem, at) | (longByte(mem, at + 1) << BYTE_BITS);
// A word shifted right twice with its sign (SEC; ROR twice) or without.
const quarter = (value) =>
  value & WORD_SIGN
    ? WORD_SIGN | (WORD_SIGN >>> 1) | (value >>> QUARTER_SHIFT)
    : value >>> QUARTER_SHIFT;

// Enter the visible sprite parts of one object.
export function enterObjectSpritesInPlace(h, slot, picture) {
  const { a } = h,
    { mem } = a,
    { wram } = mem;
  const state = objectSpriteState(mem),
    oam = state.writeSpriteByte;
  const addFlags = (bits) => {
    state.enteredFlags |= bits;
  };
  // The high table byte of the OAM entry before offset (the original's X after it).
  const highBits = (offset, table, or) => {
    const index = ((offset >>> QUARTER_SHIFT) - 1) & WORD_MASK,
      bits = longByte(mem, table + index);
    state.scratchByte = bits;
    const x = (index & ~BYTE_MASK) | ((index & BYTE_MASK) >>> QUARTER_SHIFT);
    state.writeSizeByte(x, or ? bits | state.readSizeByte(x) : bits & state.readSizeByte(x));
    return x;
  };
  // The working index of the wall map and the parts (X in the original).
  let x;
  // Every exit of the original returns with its RTS here.
  const leave = () => undefined;
  const hide = () => {
    setLowObjectWord(
      wram,
      'flags',
      state.enteredObject,
      lowObjectWord(wram, 'flags', slot) | SPRITE_FLAGS.hidden,
    );
    return leave();
  };

  // The picture, its anchor, the palette slot and the projection.
  state.enteredObject = slot;
  state.enteredFlags = 0;
  state.picture = picture | HIGH_PICTURE;
  state.pictureBank = PICTURE_BANK + (picture >>> (WORD_BITS - 1));
  const pictureAt = (offset) =>
    ((state.pictureBankByte << WORD_BITS) + state.picture + offset) & LONG_MASK;
  state.anchorX = longByte(mem, pictureAt(0)) << 1;
  state.anchorY = longByte(mem, pictureAt(1)) << 1;
  setLowObjectWord(
    wram,
    'flags',
    slot,
    lowObjectWord(wram, 'flags', slot) &
      ~(SPRITE_FLAGS.onScreen | SPRITE_FLAGS.covered | SPRITE_FLAGS.hidden),
  );
  const palette = lowObjectWord(wram, 'palette', slot);
  state.paletteSlot = paletteSlotInPlace(wram, palette);
  state.depth = lowObjectWord(wram, 'diagonal', slot) >>> QUARTER_SHIFT;
  const cameraY = state.camera.y >>> QUARTER_SHIFT;
  state.cameraY = cameraY;
  const cellY = quarter(
    (ROW_BASE -
      lowObjectWord(wram, 'diagonal', slot) -
      lowObjectWord(wram, 'height', slot) -
      state.anchorY) &
      WORD_MASK,
  );
  state.cellY = cellY;
  const top = (cellY - cameraY) & WORD_MASK;
  if (!(top & WORD_SIGN) && top >= VISIBLE_HEIGHT) return hide();
  state.topY = top;
  state.screenY = top;
  const cameraX = state.camera.x >>> QUARTER_SHIFT;
  state.cameraX = cameraX;
  const cellX = quarter(
    (COLUMN_BASE +
      lowObjectWord(wram, 'y', slot) -
      lowObjectWord(wram, 'x', slot) -
      state.anchorX) &
      WORD_MASK,
  );
  state.cellX = cellX;
  const left = (cellX - cameraX) & WORD_MASK;
  if (!(left & WORD_SIGN) && left >= VISIBLE_WIDTH) return hide();
  state.screenX = left;
  state.tile = lowObjectWord(wram, 'vramSlotHead', slot);
  state.depthOrder = lowObjectWord(wram, 'depthOrder', slot);
  // The size: rows of parts (high nibble) and columns; entirely above or left: hidden.
  const size = longWord(mem, pictureAt(PICTURE_SIZE)),
    height = size & ROWS_MASK;
  state.scratch = height;
  if ((height + top + CELL_SIZE) & WORD_SIGN) return hide();
  state.cellRows = height >>> CELL_ROW_SHIFT;
  state.rows = height >>> NIBBLE_BITS;
  state.rowsLeft = height >>> NIBBLE_BITS;
  const columns = size & NIBBLE_MASK;
  state.columns = columns;
  state.columnsLeft = columns;
  state.cellColumns = columns << 1;
  if (((columns << NIBBLE_BITS) + left + CELL_SIZE) & WORD_SIGN) return hide();

  const depthOrder = state.depthOrder;
  if (depthOrder) {
    // All parts in front, or all behind (covered).
    let priority = OAM_PRIORITY_2;
    if (depthOrder & WORD_SIGN) {
      addFlags(SPRITE_FLAGS.covered);
      priority = OAM_PRIORITY_3;
    }
    x = 0;
    do {
      let rows = state.rows;
      do {
        state.masks.write(x, priority);
        x = (x + 2) & WORD_MASK;
        rows = (rows - 1) & WORD_MASK;
      } while (rows);
      state.columnsLeft = state.columnsLeft - 1;
    } while (state.columnsLeft);
  } else {
    walkWallMap();
    occlusionGrid();
  }
  return enterParts();

  // Walk the covered wall cells, recording tiles and masks.
  function walkWallMap() {
    const rowOffset = cellY & CELL_OFFSET_MASK;
    if (rowOffset) state.cellRows = state.cellRows + 1;
    state.rowOffset = rowOffset;
    state.columnAligned = cellX;
    const alignedX = cellX & CELL_ALIGN;
    if (alignedX !== cellX) {
      state.cellColumns = state.cellColumns + 1;
      state.columnAligned = 0;
    }
    const columnBytes = (alignedX << CELL_BYTE_SHIFT) & WORD_MASK;
    state.scratch = columnBytes;
    state.cellX = alignedX - cameraX;
    const rows = cellY & MAP_WORD_ROWS,
      rowWord = rows & WORD_SIGN ? SIGN_NIBBLE | (rows >>> NIBBLE_BITS) : rows >>> NIBBLE_BITS;
    let mapWord = rowWord | columnBytes;
    state.mapWord = mapWord;
    state.columnWord = mapWord;
    x = mapWord;
    const cellIndex = (cellY & MAP_CELL_INDEX) >>> 1;
    state.scratch = cellIndex;
    state.cellOffset = (cellIndex >>> 1) + cellIndex;
    state.cellY = (cellY & CELL_ALIGN) - cameraY;
    state.topCellY = (cellY & CELL_ALIGN) - cameraY;
    const firstCells = (WORD_CELL_BYTES - cellIndex) >>> CELL_BYTE_SHIFT;
    state.firstWordCells = firstCells;
    state.wordCells = firstCells;
    let y = 0;
    const decrement = (name) => {
      state[name]--;
      return state[name];
    };
    for (;;) {
      state.cellRowsLeft = state.cellRows;
      let value = state.wallMap(x),
        mapMode = value & WORD_SIGN ? 'empty' : 'first';
      column: for (;;) {
        if (mapMode === 'empty') {
          // No walls in this map word.
          for (;;) {
            state.masks.write(y, 0);
            state.tiles.write(y, 0);
            y = (y + 2) & WORD_MASK;
            if (!decrement('cellRowsLeft')) break column;
            if (!decrement('wordCells')) break;
          }
        } else {
          if (mapMode === 'first') value = (value + state.cellOffset) & WORD_MASK;
          x = value;
          state.masks.write(y, wallCell(x, y));
          y = (y + 2) & WORD_MASK;
          if (!decrement('cellRowsLeft')) break;
          if (decrement('wordCells')) {
            value = (x + OCCLUSION_LAYOUT.cellBytes) & WORD_MASK;
            mapMode = 'cell';
            continue;
          }
        }
        // The next map word of the column.
        state.wordCells = OCCLUSION_LAYOUT.wordCells;
        x = (state.mapWord + 2) & WORD_MASK;
        state.mapWord = x;
        value = state.wallMap(x);
        mapMode = value & WORD_SIGN ? 'empty' : 'cell';
      }
      if (!decrement('cellColumns')) break;
      state.wordCells = state.firstWordCells;
      const next =
        (y & ~(OCCLUSION_LAYOUT.columnBytes - 1) & WORD_MASK) + OCCLUSION_LAYOUT.columnBytes;
      y = next & WORD_MASK;
      mapWord = (state.columnWord + MAP_COLUMN_BYTES + (next > WORD_MASK ? 1 : 0)) & WORD_MASK;
      state.columnWord = mapWord;
      state.mapWord = mapWord;
      x = mapWord;
    }
  }

  // The map cell at x for the occlusion cell y: the first wall lower than the object's
  // depth puts its tile in front; returns the mask.
  function wallCell(cell, y) {
    const depth = state.depth;
    for (let layer = 0; layer < WALL_LAYERS; layer++) {
      const wallHeight = state.wallHeight(2 * layer + cell);
      if (wallHeight & WORD_SIGN) {
        if (!layer) {
          state.tiles.write(y, 0);
          return 0;
        }
        break;
      }
      if (wallHeight < depth) {
        state.tiles.write(y, state.wallTile(2 * layer + cell));
        if (layer) return WORD_MASK;
        addFlags(SPRITE_FLAGS.frontWall);
        return 0;
      }
    }
    addFlags(SPRITE_FLAGS.open);
    state.tiles.write(y, 0);
    return WORD_MASK;
  }

  // Resolve each part priority and enter covering wall sprites.
  function occlusionGrid() {
    const aligned = state.columnAligned !== 0,
      grid = GRIDS[(aligned ? 'CD' : 'AB')[state.rowOffset ? 0 : 1]];
    let index = 0,
      y = 0;
    for (;;) {
      const covered = grid.checks.some((offset) => state.masks.read(y + offset));
      let priority = OAM_PRIORITY_2;
      if (covered) {
        // The original pushes the grid index and, at the next column, the cell x over
        // the wall sprites; those words lie only in free stack bytes and are kept in
        // locals (game state only, user decision 2026-11-17).
        let cellX;
        for (const step of grid.steps) {
          if (step[0] === 'c') {
            const tile = state.tiles.read(y + parseInt(step.slice(1), HEX_RADIX));
            wallSprite(tile, y);
          } else if (step === 'hide') addFlags(SPRITE_FLAGS.hidden);
          else if (step === 'first') {
            state.firstCellY = state.cellY;
            state.cellY = state.cellY + CELL_SIZE;
          } else if (step === 'down') state.cellY = state.cellY + CELL_SIZE;
          else if (step === 'next' || step === 'nextOnly') {
            cellX = state.cellX;
            state.cellX = state.cellX + CELL_SIZE;
            if (step === 'next') state.cellY = state.firstCellY;
          } else if (step === 'top') state.cellY = state.firstCellY;
          else if (step === 'right') state.cellX = state.cellX + CELL_SIZE;
        }
        state.cellX = cellX;
        priority = OAM_PRIORITY_3;
      }
      state.masks.write(index, priority);
      index = (index + 2) & WORD_MASK;
      state.rowsLeft = state.rowsLeft - 1;
      if (state.rowsLeft) {
        state.cellY = state.cellY + PART_SIZE;
        y = (y + PART_CELL_BYTES) & WORD_MASK;
        continue;
      }
      state.columnsLeft = state.columnsLeft - 1;
      if (!state.columnsLeft) return;
      const next = (y & ~(PART_COLUMN_BYTES - 1) & WORD_MASK) + PART_COLUMN_BYTES;
      y = next & WORD_MASK;
      state.cellX = state.cellX + PART_SIZE + (next > WORD_MASK ? 1 : 0);
      state.cellY = state.topCellY;
      state.rowsLeft = state.rows;
    }
  }

  // tile is cleared once an OAM entry is left for it.
  function wallSprite(tile, y) {
    if (tile) {
      let offset = state.oamOffset;
      if (offset < OAM_LOW_TABLE_BYTES) {
        oam(offset + OAM_NAME_BYTE, (tile | OAM_NAME_HIGH) & BYTE_MASK);
        oam(offset + OAM_NAME_BYTE + 1, ((tile | OAM_NAME_HIGH) >>> BYTE_BITS) & BYTE_MASK);
        state.tiles.write(y, 0);
        const row = state.cellY,
          column = state.cellX;
        if (
          !(row & WORD_SIGN) &&
          row < VISIBLE_HEIGHT &&
          !(column & WORD_SIGN) &&
          column < VISIBLE_WIDTH
        ) {
          oam(offset, column & BYTE_MASK);
          oam(offset + OAM_Y_BYTE, (row - 1) & BYTE_MASK);
          offset = (offset + OAM_ENTRY_BYTES) & WORD_MASK;
          state.oamOffset = offset;
          highBits(offset, SMALL_SPRITE_BITS, false);
        }
      }
    }
  }

  function enterParts() {
    addFlags(SPRITE_FLAGS.onScreen);
    state.rowsLeft = state.rows;
    let part = PICTURE_PARTS;
    for (;;) {
      const screenX = state.screenX,
        screenY = state.screenY,
        visible =
          (screenX >= EDGE_MIN || screenX < VISIBLE_WIDTH) &&
          (screenY >= EDGE_MIN || screenY < VISIBLE_HEIGHT),
        byte = longByte(mem, pictureAt(part));
      let next = !(byte & PART_EMPTY);
      if (visible && next) {
        x = (part << 1) & WORD_MASK;
        state.priority = state.partPriority(x);
        x = state.oamOffset;
        if (x >= OAM_LOW_TABLE_BYTES) next = false;
        else {
          oam(x, screenX & BYTE_MASK);
          oam(x + OAM_Y_BYTE, (screenY - 1) & BYTE_MASK);
          oam(x + OAM_NAME_BYTE, state.tileByte);
          oam(
            x + OAM_ATTRIBUTE_BYTE,
            (byte & OAM_FLIP_MASK) | state.paletteSlotByte | state.priorityByte,
          );
          x = (x + OAM_ENTRY_BYTES) & WORD_MASK;
          state.oamOffset = x;
          if (state.screenXHigh & BYTE_SIGN) x = highBits(x, HIGH_X_BITS, true);
        }
      }
      if (next) {
        // The next VRAM tile of the slot chain (a byte).
        x = state.tile;
        state.tileByte = state.nextTile(x);
      }
      part = (part + 1) & WORD_MASK;
      state.rowsLeft = state.rowsLeft - 1;
      if (state.rowsLeft) {
        state.screenY = state.screenY + PART_SIZE;
        continue;
      }
      state.columns = state.columns - 1;
      if (!state.columns) break;
      state.screenX = state.screenX + PART_SIZE;
      state.rowsLeft = state.rows;
      state.screenY = state.topY;
    }
    // Front walls alone leave the flags; open cells cover the object, both hide it.
    const entered = state.enteredFlags,
      cells = entered & SPRITE_FLAGS.cellBits,
      object = state.enteredObject;
    let bits = entered;
    if (cells === SPRITE_FLAGS.cellBits)
      bits = (entered & ~SPRITE_FLAGS.cellBits) | SPRITE_FLAGS.hidden;
    else if (cells)
      bits =
        (entered & ~SPRITE_FLAGS.cellBits) |
        (cells & SPRITE_FLAGS.frontWall ? 0 : SPRITE_FLAGS.covered);
    setLowObjectWord(wram, 'flags', object, lowObjectWord(wram, 'flags', object) | bits);
    return leave();
  }
}
