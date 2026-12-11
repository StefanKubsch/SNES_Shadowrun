// Rebuild moving boxes, then visit movement and animation in separate passes.
import { objectIndex, objectTable } from '../state/objects.mjs';
import { movingGridState, MOVING_GRID_LAYOUT, MOTION_FLAGS } from '../state/moving-grid.mjs';
import { moveObject } from './object-move.mjs';
import { stepAnimationInPlace } from './object-animation.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { FRAME_BANK } from '../content/animations.mjs';

const POSITION_SHIFT = 2,
  // A cell column from the masked x (ASL three times, then the high byte), a cell row
  // from the masked y (LSR once): column + row is the cell's byte offset.
  COLUMN_SHIFT = 5,
  ROW_SHIFT = 1,
  // The box offset over 4 indexes the box's object word (7F:E214).
  NODE_BYTES = 2,
  NO_NODE = WORD_MASK;
// Link box (its offset) into the cells: the lowest corner's, and unless the box lies
// in one cell the highest corner's, and unless that equals either mixed corner, both
// mixed corners (81:846E; the original does not compare the last with the first).
function linkBox(wram, box, cells) {
  const state = movingGridState(wram);
  const [c00, c11, c10, c01] = cells;
  state.linkedBox = box;
  let node = state.nextNode;
  const link = (cell) => {
    state.node(node).boxOffset = box;
    state.node(node).next = state.readHead(cell);
    state.writeHead(cell, node);
    node = (node + NODE_BYTES) & WORD_MASK;
  };
  link(c00);
  if (c00 !== c11) {
    link(c11);
    if (c11 !== c10 && c11 !== c01) {
      link(c10);
      link(c01);
    }
  }
  state.nextNode = node;
}

// The collision boxes of the draw list's objects (81:8799), with the grid clear 81:80F7.
function buildCollisionList(wram) {
  const state = movingGridState(wram);
  const objects = objectTable(wram);
  for (let cell = 0; cell < MOVING_GRID_LAYOUT.cells; cell++)
    state.writeHead(cell * NODE_BYTES, NO_NODE);
  const nodes = state.staticNodeEnd;
  state.nextNode = nodes;
  const last = state.lastIndex;
  if (last & WORD_SIGN) return;
  state.boxOffset = MOVING_GRID_LAYOUT.firstBox;
  for (let index = last; !(index & WORD_SIGN); index = (index - 2) & WORD_MASK) {
    const slot = state.readObject(index),
      i = objectIndex(slot);
    if (!(objects.flags[i] & MOTION_FLAGS.inGrid) || !objects.boxHeight[i]) continue;
    const box = state.boxOffset,
      x = objects.x[i] >>> POSITION_SHIFT,
      yPos = objects.y[i] >>> POSITION_SHIFT;
    state.x = x;
    const x0 = (x + objects.boxX1[i]) & WORD_MASK;
    state.box(box).x0 = x0;
    const columnX0 = (x0 & MOVING_GRID_LAYOUT.coordinateMask) >>> COLUMN_SHIFT;
    state.columnX0 = columnX0;
    state.y = yPos;
    const y0 = (yPos + objects.boxY1[i]) & WORD_MASK;
    state.box(box).y0 = y0;
    const rowY0 = (y0 & MOVING_GRID_LAYOUT.coordinateMask) >>> ROW_SHIFT;
    state.rowY0 = rowY0;
    const c00 = rowY0 | columnX0;
    state.cell00 = c00;
    const bottom = objects.height[i] >>> POSITION_SHIFT;
    state.box(box).bottom = bottom;
    state.box(box).top = bottom + objects.boxHeight[i];
    const x1 = (objects.boxX2[i] + x) & WORD_MASK;
    state.box(box).x1 = x1;
    const columnX1 = (x1 & MOVING_GRID_LAYOUT.coordinateMask) >>> COLUMN_SHIFT;
    state.columnX1 = columnX1;
    const y1 = (objects.boxY2[i] + yPos) & WORD_MASK;
    state.box(box).y1 = y1;
    const rowY1 = (y1 & MOVING_GRID_LAYOUT.coordinateMask) >>> ROW_SHIFT;
    state.rowY1 = rowY1;
    const c11 = rowY1 | columnX1,
      c10 = columnX1 | rowY0,
      c01 = columnX0 | rowY1;
    state.cell11 = c11;
    state.cell10 = c10;
    state.cell01 = c01;
    linkBox(wram, box, [c00, c11, c10, c01]);
    const next = (box + MOVING_GRID_LAYOUT.boxBytes) & WORD_MASK;
    state.boxOffset = next;
    state.writeOwner(box, slot);
  }
}

// Move and animate the objects (80:AFC4) on the main loop's access h (data bank 80);
// movement, target walking and animation compose their actual bodies directly. The main
// loop runs it without its JSR frame; the RTS form for register-level callers is
// moveAndAnimateJsr in tools/register-forms/jsr-forms.mjs.
export function moveAndAnimateInPlace(h) {
  const { wram } = h.a.mem,
    objects = objectTable(wram),
    state = movingGridState(wram);
  buildCollisionList(wram);
  const last = state.lastIndex;
  if (last & WORD_SIGN) return;
  // Each listed object that is not halted: its movement, then in a second pass its animation.
  const pass = (run) => {
    for (let index = last; !(index & WORD_SIGN); index = (index - 2) & WORD_MASK) {
      const slot = state.readObject(index, true);
      if (!(objects.flags[objectIndex(slot)] & MOTION_FLAGS.halted)) run(slot);
    }
  };
  pass((slot) => moveObject(h.a.mem.wram, h.a, slot));
  state.frameBank = FRAME_BANK;
  pass((slot) => stepAnimationInPlace(h, slot));
}
