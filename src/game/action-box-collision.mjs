// Test the requested action box against distinct moving-grid corner cells.
// The largest overlapping height ignores the actor's own box and allowed player.
import { collisionQueryState } from '../state/collision-query.mjs';
import { STATIC_GRID_LAYOUT } from '../state/static-grid.mjs';
import { ACTION_TABLE } from '../data/actions.mjs';
import {
  BYTE_BITS,
  BYTE_SIGN,
  HIGH_BYTE_MASK,
  LONG_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { longObjectWord } from '../state/objects.mjs';

// The shape's edge offsets (bytes 3 to 6) and height (byte 7).
const SHAPE_FIRST_EDGE = 3,
  SHAPE_HEIGHT = 7;
// The player figure's box is passed by an object with both flag bits 0 and 1.
const PLAYER_PASSES = 3;
// A position over 4 in quarter units; a cell column from the masked x (ASL three times,
// then XBA), a cell row from the masked y (LSR once); a box offset over 4 indexes its
// object word.
const POSITION_SHIFT = 2,
  COLUMN_SHIFT = 3,
  ROW_SHIFT = 1,
  TOP_BIT = WORD_BITS - 1;
const FOUND = WORD_MASK;

const swapBytes = (value) => ((value >>> BYTE_BITS) | (value << BYTE_BITS)) & WORD_MASK;

// The moving boxes of a cell's list from node on (81:8686): the largest height of an
// overlapping box above the object's bottom goes to word 3B.
function searchBoxes(mem, node) {
  const state = collisionQueryState(mem);
  do {
    const offset = state.node(node).boxOffset,
      box = state.box(offset);
    check: {
      if (state.highX < box.x0) break check;
      if (box.x1 < state.lowX) break check;
      if (state.highY < box.y0) break check;
      if (box.y1 < state.lowY) break check;
      if (state.top < box.bottom) break check;
      const top = box.top,
        bottom = state.bottom;
      if (top < bottom) break check;
      const height = top - bottom;
      if (height < state.height) break check;
      const owner = state.readOwner(offset);
      if (owner === state.movedObject) break check;
      if (
        owner === state.player &&
        (longObjectWord(mem, 'flags', state.movedObject) & PLAYER_PASSES) === PLAYER_PASSES
      )
        break check;
      state.height = height;
    }
    node = state.node(node).next;
  } while (!(node & WORD_SIGN));
}

// The cell search 80:8486: true when a height was found.
function searchCell(mem, cell) {
  const state = collisionQueryState(mem);
  const node = state.movingHead(cell);
  if (!(node & WORD_SIGN)) searchBoxes(mem, node);
  return state.height !== 0;
}

// A box edge: the object's position field over 4 plus the edge offset in word at.
function edge(mem, field, object, at) {
  const state = collisionQueryState(mem);
  const value = ((longObjectWord(mem, field, object) >>> POSITION_SHIFT) + state[at]) & WORD_MASK;
  state[at] = value;
  return value;
}

// 80:8371: the collision test of the object in word 00 with its action in the direction
// of word 02; the result in word 00.
export function testActionBoxCollision(mem) {
  const state = collisionQueryState(mem);
  const object = state.objectArgument;
  state.movedObject = object;
  // The kind times two indexes the action table; the direction times two (with the bit
  // shifted out as carry) is added to the kind's entry.
  const kind = (longObjectWord(mem, 'kind', object) << 1) & WORD_MASK,
    direction = state.directionArgument;
  state.action.offset =
    ((direction << 1) & WORD_MASK) +
    mem.read16((ACTION_TABLE + kind) & LONG_MASK) +
    (direction >>> TOP_BIT);
  const actionBank = ACTION_TABLE >>> WORD_BITS;
  state.action.bankWord = actionBank;
  state.shape.bankWord = actionBank;
  state.shape.offset = mem.read16(state.action.address);
  const shapeByte = (offset) => mem.read8((state.shape.address + offset) & LONG_MASK);
  ['lowX', 'highX', 'lowY', 'highY'].forEach((at, n) => {
    const value = shapeByte(SHAPE_FIRST_EDGE + n);
    state[at] = value & BYTE_SIGN ? value | HIGH_BYTE_MASK : value;
  });
  state.top = shapeByte(SHAPE_HEIGHT);
  const moved = state.movedObject;
  state.height = 0;
  const bottom = longObjectWord(mem, 'height', moved) >>> POSITION_SHIFT;
  state.bottom = bottom;
  state.top = bottom + state.top;
  const row = (y) => (y & STATIC_GRID_LAYOUT.coordinateMask) >>> ROW_SHIFT;
  state.highYRow = row(edge(mem, 'y', moved, 'highY'));
  state.lowYRow = row(edge(mem, 'y', moved, 'lowY'));
  for (const [at, column, cell] of [
    ['lowX', 'lowXColumn', 'lowXLowY'],
    ['highX', 'highXColumn', 'highXLowY'],
  ]) {
    const x = edge(mem, 'x', moved, at);
    state[column] = swapBytes((x & STATIC_GRID_LAYOUT.coordinateMask) << COLUMN_SHIFT);
    state[cell] = state[column] | state.lowYRow;
  }
  state.highXHighY = state.highXColumn | state.highYRow;
  state.lowXHighY = state.lowXColumn | state.highYRow;
  // The four corner cells, each distinct one once, until one yields a height.
  let found = searchCell(mem, state.lowXHighY);
  if (!found) {
    const cell = state.lowXLowY;
    if (cell !== state.lowXHighY) found = searchCell(mem, cell);
  }
  if (!found) {
    const cell = state.highXLowY;
    if (cell !== state.lowXHighY && cell !== state.lowXLowY) found = searchCell(mem, cell);
  }
  if (!found) {
    const cell = state.highXHighY;
    if (cell !== state.lowXHighY && cell !== state.lowXLowY && cell !== state.highXLowY)
      found = searchCell(mem, cell);
  }
  state.objectArgument = found ? FOUND : 0;
}
