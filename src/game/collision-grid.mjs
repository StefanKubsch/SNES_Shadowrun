import { sceneBuildingState } from '../state/scene-building.mjs';
import { scenePlacementWord } from '../data/scenes.mjs';
import { definitionAddress, sceneDefinition } from '../content/object-records.mjs';
// Build static collision boxes from scene definitions and room lists, linking
// each box into all covered cells. Encoded content remains a separate boundary.
import { staticGridState, STATIC_GRID_LAYOUT } from '../state/static-grid.mjs';
import {
  DEFINITION_OBJECT_BANK,
  sceneCursorByte,
  sceneObjectDefinition,
} from '../content/scenes.mjs';
import { roomListRecord } from '../content/room-records.mjs';
import {
  roomListAddress,
  roomListByte,
  roomListCursorAt,
  roomListWord,
} from '../content/room-lists.mjs';
import { BYTE_BITS, BYTE_MASK, BYTE_SIGN, HIGH_BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

const NO_NODE = WORD_MASK;
// The last cell word, the cell column bits of a cell word index and one row step.
const LAST_CELL_WORD = STATIC_GRID_LAYOUT.lastCellOffset,
  CELL_COLUMN_MASK = 0x1e,
  CELL_ROW_STEP = 0x20,
  COLUMN_SHIFT = 3;
// Object definitions (src/data/object-types.mjs): the box count byte and the header
// size before the 5-byte parts.
const DEFINITION_BOX_COUNT = 7,
  DEFINITION_HEADER_BYTES = 8,
  PART_BYTES = 5;
// A scene object: its word (bits 13 and 14: no boxes; bit 15: flipped; the rest the
// definition) and three bytes z (bit 7: no boxes), x and y.
const OBJECT_POSITION_HIGH = 0x6000,
  OBJECT_FLIPPED = 0x8000,
  OBJECT_BYTES = 3,
  Z_SHIFT = 3,
  XY_SHIFT = 2,
  FLIPPED = WORD_MASK;
// The room lists: six words per box (x0, y0, bottom, x1, y1, top) and, with the data
// word flag, a data word; the box object word is the flag.
const LIST_BOX_FIELDS = ['x0', 'y0', 'bottom', 'x1', 'y1', 'top'],
  WITH_DATA_WORD = WORD_MASK,
  LIST_COUNT = 3;

// Link the box at byte offset box into every cell of its x and y range (81:840E).
function addBoxToGrid(wram, box) {
  const state = staticGridState(wram);
  const column = (at) => {
    const v =
      ((state.box(box)[at] & STATIC_GRID_LAYOUT.coordinateMask) << COLUMN_SHIFT) & WORD_MASK;
    return (v >>> BYTE_BITS) | ((v & BYTE_MASK) << BYTE_BITS);
  };
  const x0 = column('x0'),
    x1 = column('x1'),
    y1 = (state.box(box).y1 & STATIC_GRID_LAYOUT.coordinateMask) >>> 1;
  state.columnX0 = x0;
  state.columnX1 = x1;
  state.rowY1 = y1;
  let row = (state.box(box).y0 & STATIC_GRID_LAYOUT.coordinateMask) >>> 1;
  for (;;) {
    state.rowY0 = row;
    let cell = row | x0;
    for (;;) {
      const node = state.nextNode;
      state.node(node).boxOffset = box;
      state.node(node).next = state.readHead(cell);
      state.writeHead(cell, node);
      state.nextNode = node + 2;
      cell = (cell + 2) & WORD_MASK;
      // On to the next column up to the last one, but not past the row's end.
      const nextColumn = cell & CELL_COLUMN_MASK;
      if (!nextColumn || nextColumn > x1) break;
    }
    row = (state.rowY0 + CELL_ROW_STEP) & WORD_MASK;
    if (row > y1) return;
  }
}
// The boxes of one object list (81:84DE), from box offset box; returns the next one.
// With the scene's loaded content the list cursor holds the list index from 1
// (scene-load.mjs); without it, the list's address in the unpacked scene record.
function addObjectBoxes(mem, wram, box) {
  const state = staticGridState(wram);
  const list = state.objects.address,
    byte = (offset) => roomListByte(mem, list, offset),
    entries = sceneBuildingState(wram).content?.lists[state.objects.offset - 1].entries,
    count = entries?.length ?? byte(0);
  let offset = 1;
  if (count) state.objectsLeft = count;
  for (let left = count; left > 0; left--) {
    const source = entries?.[count - left],
      object = source ? scenePlacementWord(source) : roomListWord(mem, list, offset);
    offset += 2;
    if (!(object & OBJECT_POSITION_HIGH)) {
      state.definition.offset = sceneObjectDefinition(mem, object << 1);
      state.flipped = object & OBJECT_FLIPPED ? FLIPPED : 0;
      const z = (source?.z ?? byte(offset)) & BYTE_MASK;
      if (!(z & BYTE_SIGN)) {
        state.z = z << Z_SHIFT;
        state.x = ((source?.x ?? byte(offset + 1)) & BYTE_MASK) << XY_SHIFT;
        state.y = ((source?.y ?? byte(offset + 2)) & BYTE_MASK) << XY_SHIFT;
        box = addDefinitionBoxes(mem, wram, box);
      }
    }
    offset += OBJECT_BYTES;
    state.objectsLeft = left - 1;
  }
  state.objects.offset = (entries ? 1 : offset) + state.objects.offset;
  return box;
}
// The boxes of the object definition at direct page 0E, placed at the object's position
// (direct page 1A, 1D, 20; x and y swapped when flipped).
function addDefinitionBoxes(mem, wram, box) {
  const state = staticGridState(wram);
  const definition = definitionAddress(mem, state.definition),
    byte = (offset) => sceneCursorByte(mem, definition, offset),
    record = sceneDefinition(mem, state.definition.offset),
    boxes = record?.boxes.length ?? byte(DEFINITION_BOX_COUNT);
  if (!boxes) return box;
  state.boxesLeft = boxes;
  const parts = record?.parts.length ?? byte(0);
  state.parts = parts;
  let offset = PART_BYTES * parts + DEFINITION_HEADER_BYTES;
  for (let left = boxes; left > 0; left--) {
    const source = record?.boxes[boxes - left];
    const axes = state.flipped
      ? [
          ['y', 'y0', 'y1', 'x'],
          ['x', 'x0', 'x1', 'y'],
          ['z', 'bottom', 'top', 'z'],
        ]
      : [
          ['x', 'x0', 'x1', 'x'],
          ['y', 'y0', 'y1', 'y'],
          ['z', 'bottom', 'top', 'z'],
        ];
    for (const [axis, low, high, sourceAxis] of axes) {
      // A signed start (81:84CF) and an unsigned size.
      const start = source ? source[sourceAxis] & BYTE_MASK : byte(offset),
        signed = start & BYTE_SIGN ? start | HIGH_BYTE_MASK : start;
      state.box(box)[low] = signed + state[axis];
      state.box(box)[high] =
        (source ? source[sourceAxis + '_size'] : byte(offset + 1)) + state.box(box)[low];
      offset += 2;
    }
    state.writeOwner(box, 0);
    addBoxToGrid(wram, box);
    box = (box + STATIC_GRID_LAYOUT.boxBytes) & WORD_MASK;
    state.boxesLeft = left - 1;
  }
  return box;
}
// The boxes of one room list (81:8701): the loaded list, or the bytes at offset of
// the exceptional direct page pointer 9A; with the data word flag each box carries a
// data word. Returns the next box and list offset.
function addListBoxes(mem, wram, box, loaded, offset, dataWord) {
  const state = staticGridState(wram);
  state.dataWord = dataWord;
  const list = roomListAddress(mem, state.room.actorsEnd.address),
    entries = loaded?.entries,
    count = entries?.length ?? roomListByte(mem, list, offset);
  offset = (offset + 1) & WORD_MASK;
  if (count) state.listBoxesLeft = count;
  for (let left = count; left > 0; left--) {
    const entry = entries?.[count - left],
      fields = entry?.box ?? entry;
    for (const [n, at] of LIST_BOX_FIELDS.entries()) {
      state.box(box)[at] = fields?.[n] ?? roomListWord(mem, list, offset);
      offset = (offset + 2) & WORD_MASK;
    }
    if (dataWord) offset = (offset + 2) & WORD_MASK;
    state.writeOwner(box, dataWord);
    addBoxToGrid(wram, box);
    box = (box + STATIC_GRID_LAYOUT.boxBytes) & WORD_MASK;
    state.listBoxesLeft = left - 1;
  }
  return [box, offset];
}

// Build the static collision grid of the room (81:8756).
export function buildCollisionGrid(mem, wram) {
  const state = staticGridState(wram);
  state.nextNode = 0;
  state.boxEnd = 0;
  for (let cell = LAST_CELL_WORD; cell >= 0; cell -= 2) state.writeHead(cell, NO_NODE);
  let box = state.boxEnd;
  state.definition.bank = DEFINITION_OBJECT_BANK;
  box = addObjectBoxes(mem, wram, box);
  box = addObjectBoxes(mem, wram, box);
  const first = state.room.actorsEnd.address;
  let offset = 0,
    list = roomListRecord(mem, first);
  for (let n = 0; n < LIST_COUNT; n++) {
    [box, offset] = addListBoxes(mem, wram, box, list, offset, n ? WITH_DATA_WORD : 0);
    if (!n)
      state.room.scriptList.offset =
        (list?.next ?? roomListCursorAt(mem, roomListAddress(mem, first), offset)) & WORD_MASK;
    list = list && roomListRecord(mem, list.next);
  }
  state.boxEnd = box;
  state.nodeEnd = state.nextNode;
}
