// Search leading edges or distinct corner cells against static and moving boxes.
// Static objects, the player and the searching object retain their separate filters.
import { objectIndex, objectTable } from '../state/objects.mjs';
import { motionCollisionState, MOTION_COLLISION } from '../state/motion-collision.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const POSITION_SHIFT = 2,
  // A cell column from the masked x (ASL three times, then XBA), a cell row from the
  // masked y (LSR once): column + row is the cell's byte offset.
  COLUMN_SHIFT = 5,
  ROW_SHIFT = 1,
  // Class three ignores the player and can stand on a static object box.
  SPECIAL_CLASS = 3,
  SPECIAL_CLASS_HEIGHT = 0x40;

// The height a box offers the searching object (its top above the object's bottom), or
// null when the box does not overlap the object's box or offers no more than the result.
function offeredHeight(test, box) {
  const { state, box: own } = test,
    other = state.box(box);
  if (own.x1 < other.x0 || other.x1 < own.x0) return null;
  if (own.y1 < other.y0 || other.y1 < own.y0) return null;
  if (own.top < other.bottom) return null;
  const top = other.top,
    height = (top - own.bottom) & WORD_MASK;
  if (top < own.bottom || height < test.result) return null;
  return height;
}

// The searching object's centre inside a static box from its bottom up.
function centreInside(test, box) {
  const { state, objects, i } = test,
    other = state.box(box),
    x = objects.x[i] >>> POSITION_SHIFT,
    y = objects.y[i] >>> POSITION_SHIFT;
  return (
    x >= other.x0 &&
    x < other.x1 &&
    y >= other.y0 &&
    y < other.y1 &&
    test.box.bottom >= other.bottom
  );
}

// Search one static or moving list from its first node.
function searchList(test, node, isStatic) {
  const { state, slot, objects, i } = test,
    special = () => (objects.flags[i] & MOTION_COLLISION.classMask) === SPECIAL_CLASS;
  for (; !(node & WORD_SIGN); node = state.node(node).next) {
    const box = state.node(node).boxOffset,
      height = offeredHeight(test, box);
    if (height === null) continue;
    if (isStatic) {
      if (!state.owner(box)) test.result = height;
      else if (special() && centreInside(test, box)) test.result = SPECIAL_CLASS_HEIGHT;
      continue;
    }
    const object = state.owner(box);
    if (object === slot) continue;
    if (object !== state.player || !special()) test.result = height;
  }
}

// One cell search: the static list, then the moving list. True when no
// height was found so far.
function searchCell(test, cell) {
  const { state } = test;
  const first = state.staticHead(cell);
  if (!(first & WORD_SIGN)) searchList(test, first, true);
  const moving = state.movingHead(cell);
  if (!(moving & WORD_SIGN)) searchList(test, moving, false);
  return test.result === 0;
}

// The box of an object in quarter units, moved by dx and dy position units: lowest and
// highest x and y, bottom and top, and the grid cells of its four corners.
function objectBox(objects, i, dx = 0, dy = 0) {
  const x = ((objects.x[i] + dx) & WORD_MASK) >>> POSITION_SHIFT,
    y = ((objects.y[i] + dy) & WORD_MASK) >>> POSITION_SHIFT,
    bottom = objects.height[i] >>> POSITION_SHIFT,
    add = (a, b) => (a + b) & WORD_MASK,
    column = (v) => (v & MOTION_COLLISION.coordinateMask) >>> COLUMN_SHIFT,
    row = (v) => (v & MOTION_COLLISION.coordinateMask) >>> ROW_SHIFT;
  const box = {
    x0: add(x, objects.boxX1[i]),
    x1: add(x, objects.boxX2[i]),
    y0: add(y, objects.boxY1[i]),
    y1: add(y, objects.boxY2[i]),
    bottom,
    top: add(bottom, objects.boxHeight[i]),
  };
  const columnX0 = column(box.x0),
    columnX1 = column(box.x1),
    rowY0 = row(box.y0),
    rowY1 = row(box.y1);
  box.cellX0Y0 = rowY0 | columnX0;
  box.cellX1Y0 = rowY0 | columnX1;
  box.cellX0Y1 = rowY1 | columnX0;
  box.cellX1Y1 = rowY1 | columnX1;
  return box;
}

function beginTest(wram, slot) {
  const objects = objectTable(wram),
    i = objectIndex(slot);
  return {
    state: motionCollisionState(wram),
    slot,
    objects,
    i,
    box: objectBox(objects, i),
    result: 0,
  };
}
const finish = (test) => ({ height: test.result, free: test.result === 0 });

// An edge test: search the first cell, then the second unless it is the same.
function edgeTest(wram, slot, first, second) {
  const test = beginTest(wram, slot);
  searchCell(test, test.box[first]);
  if (test.box[second] !== test.box[first]) searchCell(test, test.box[second]);
  return finish(test);
}

// Upper x edge: the cells of the highest x.
export const upperXEdge = (wram, slot) => edgeTest(wram, slot, 'cellX1Y1', 'cellX1Y0');
// Lower x edge: the cells of the lowest x.
export const lowerXEdge = (wram, slot) => edgeTest(wram, slot, 'cellX0Y1', 'cellX0Y0');
// Upper y edge: the cells of the highest y.
export const upperYEdge = (wram, slot) => edgeTest(wram, slot, 'cellX1Y1', 'cellX0Y1');
// Lower y edge: the cells of the lowest y.
export const lowerYEdge = (wram, slot) => edgeTest(wram, slot, 'cellX1Y0', 'cellX0Y0');

// The owners of the static and moving boxes that the object's box, moved by dx and dy
// position units, overlaps (auto-open doors, src/game/auto-open-doors.mjs).
export function ownersAhead(wram, slot, dx, dy) {
  const state = motionCollisionState(wram),
    own = objectBox(objectTable(wram), objectIndex(slot), dx, dy),
    owners = new Set();
  for (const cell of new Set([own.cellX0Y0, own.cellX1Y0, own.cellX0Y1, own.cellX1Y1]))
    for (const head of [state.staticHead(cell), state.movingHead(cell)])
      for (let node = head; !(node & WORD_SIGN); node = state.node(node).next) {
        const box = state.node(node).boxOffset,
          other = state.box(box),
          owner = state.owner(box);
        if (!owner || owner === slot || own.x1 < other.x0 || other.x1 < own.x0) continue;
        if (own.y1 < other.y0 || other.y1 < own.y0) continue;
        if (own.top >= other.bottom && other.top >= own.bottom) owners.add(owner);
      }
  return owners;
}

// Height test: the four corner cells, each distinct one once, until a cell
// offers a height.
export function heightCells(wram, slot) {
  const test = beginTest(wram, slot),
    b = test.box,
    cells = [b.cellX0Y1, b.cellX0Y0, b.cellX1Y0, b.cellX1Y1];
  for (let n = 0; n < cells.length; n++)
    if (!cells.slice(0, n).includes(cells[n]) && !searchCell(test, cells[n])) break;
  return finish(test);
}
