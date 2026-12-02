// Moving collision grid and motion-pass workspace. Cells, boxes, nodes and owners
// index the collision owner (bounded over all rooms, collision.mjs); the motion
// pass words resolve to their owners or the scratch slots.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS, objectDrawList, drawEntryInLowMirror } from './object-lists.mjs';
import { collisionField } from './collision.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const MOVING_GRID_LAYOUT = Object.freeze({
  cells: W.COLLISION_CELLS,
  firstBox: W.MOVING_BOX_FIRST,
  boxBytes: W.COLLISION_BOX_BYTES,
  coordinateMask: W.CELL_COORDINATE_MASK,
});
export const MOTION_FLAGS = Object.freeze({ halted: W.OBJECT_HALTED, inGrid: W.OBJECT_IN_GRID });
const OWNER_SHIFT = 2;
const MOTION_FIELDS = {
  x: 0x1a,
  y: 0x1d,
  boxOffset: 0x20,
  columnX0: 0x3e,
  frameBank: 0x40,
  columnX1: 0x41,
  rowY0: 0x44,
  rowY1: 0x47,
  linkedBox: 0x4d,
  cell00: 0x50,
  cell11: 0x53,
  cell10: 0x56,
  cell01: 0x59,
  nextNode: 0xa0,
  lastIndex: OBJECT_LIST_FIELDS.lastDraw,
  staticNodeEnd: W.STATIC_NODE_END,
};
const BOX_FIELDS = ['x0', 'x1', 'y0', 'y1', 'bottom', 'top'];
const states = new WeakMap();
export function movingGridState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    field = (name, offset) => collisionField(wram, name, offset),
    boxes = new Map(),
    nodes = new Map();
  state = Object.defineProperties(
    {
      readObject(offset, checked = false) {
        if (checked && !drawEntryInLowMirror(offset))
          taskStop('object_slot_required', { base: OBJECT_LIST_FIELDS.draw, index: offset });
        return objectDrawList(wram).read(offset);
      },
      readHead: (offset) => field('movingHeads', offset).get(),
      writeHead: (offset, value) => field('movingHeads', offset).set(value),
      writeOwner: (offset, value) => field('owners', offset >>> OWNER_SHIFT).set(value),
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          box = Object.defineProperties(
            {},
            Object.fromEntries(BOX_FIELDS.map((name) => [name, field(name, offset)])),
          );
          boxes.set(offset, box);
        }
        return box;
      },
      node(offset) {
        let node = nodes.get(offset);
        if (!node) {
          node = Object.defineProperties(
            {},
            {
              boxOffset: field('nodeBoxes', offset),
              next: field('nodeNext', offset),
            },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    Object.fromEntries(
      Object.entries(MOTION_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
