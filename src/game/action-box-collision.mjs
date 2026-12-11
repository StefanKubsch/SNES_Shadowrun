// Test the requested action box against distinct moving-grid corner cells.
// The largest overlapping height ignores the actor's own box and allowed player.
import { collisionQueryState } from '../state/collision-query.mjs';
import { STATIC_GRID_LAYOUT } from '../state/static-grid.mjs';
import { ACTION_BANK, selectedAction, actionEntry, actionRecord } from '../content/actions.mjs';
import { BYTE_BITS, BYTE_SIGN, HIGH_BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { longObjectWord } from '../state/objects.mjs';

// The player figure's box is passed by an object with both flag bits 0 and 1.
const PLAYER_PASSES = 3;
// A position over 4 in quarter units; a cell column from the masked x (ASL three times,
// then XBA), a cell row from the masked y (LSR once); a box offset over 4 indexes its
// object word.
const POSITION_SHIFT = 2,
  COLUMN_SHIFT = 3,
  ROW_SHIFT = 1;
const FOUND = WORD_MASK;
// The four signed edge offsets in the action header's box.
const BOX = Object.freeze({ lowX: 0, highX: 1, lowY: 2, highY: 3 });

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

// A box edge: the object's position field over 4 plus the edge offset; the caller
// stores it back in the offset's word.
const edge = (mem, field, object, offset) =>
  ((longObjectWord(mem, field, object) >>> POSITION_SHIFT) + offset) & WORD_MASK;
const signedByte = (value) => (value & BYTE_SIGN ? value | HIGH_BYTE_MASK : value);

// 80:8371: the collision test of the object in word 00 with its action in the direction
// of word 02; the result in word 00.
export function testActionBoxCollision(mem) {
  const state = collisionQueryState(mem);
  const object = state.objectArgument;
  state.movedObject = object;
  // The kind times two indexes the action table; the direction times two (with the bit
  // shifted out as carry) is added to the kind's entry.
  const kind = longObjectWord(mem, 'kind', object),
    direction = state.directionArgument;
  const action = selectedAction(mem, kind, direction);
  state.action.offset = actionEntry(action);
  state.action.bankWord = ACTION_BANK;
  state.shape.bankWord = ACTION_BANK;
  const selected = actionRecord(mem, action, false);
  state.shape.offset = selected.token;
  const shape = selected.header,
    box = shape.box;
  state.lowX = signedByte(box[BOX.lowX]);
  state.highX = signedByte(box[BOX.highX]);
  state.lowY = signedByte(box[BOX.lowY]);
  state.highY = signedByte(box[BOX.highY]);
  state.top = shape.height;
  const moved = state.movedObject;
  state.height = 0;
  const bottom = longObjectWord(mem, 'height', moved) >>> POSITION_SHIFT;
  state.bottom = bottom;
  state.top = bottom + state.top;
  state.highY = edge(mem, 'y', moved, state.highY);
  state.highYRow = (state.highY & STATIC_GRID_LAYOUT.coordinateMask) >>> ROW_SHIFT;
  state.lowY = edge(mem, 'y', moved, state.lowY);
  state.lowYRow = (state.lowY & STATIC_GRID_LAYOUT.coordinateMask) >>> ROW_SHIFT;
  state.lowX = edge(mem, 'x', moved, state.lowX);
  state.lowXColumn = swapBytes((state.lowX & STATIC_GRID_LAYOUT.coordinateMask) << COLUMN_SHIFT);
  state.lowXLowY = state.lowXColumn | state.lowYRow;
  state.highX = edge(mem, 'x', moved, state.highX);
  state.highXColumn = swapBytes((state.highX & STATIC_GRID_LAYOUT.coordinateMask) << COLUMN_SHIFT);
  state.highXLowY = state.highXColumn | state.lowYRow;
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
