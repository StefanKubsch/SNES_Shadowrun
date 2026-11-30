// Moving collision grid and motion-pass workspace. This caller wraps each byte
// through the state buffer; its owner stores deliberately differ from long bus writes.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { readStateByte, writeStateByte } from './objects.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const MOVING_GRID_LAYOUT = Object.freeze({
  cells: W.COLLISION_CELLS,
  firstBox: W.MOVING_BOX_FIRST,
  boxBytes: W.COLLISION_BOX_BYTES,
  coordinateMask: W.CELL_COORDINATE_MASK,
});
export const MOTION_FLAGS = Object.freeze({ halted: W.OBJECT_HALTED, inGrid: W.OBJECT_IN_GRID });
const MEMORY_BYTES = 0x20000,
  MEMORY_BASE = 0x7e0000,
  LOW_MIRROR_END = 0x2000,
  OWNER_SHIFT = 2;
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
const BOX_FIELDS = {
  x0: W.COLLISION_BOX_X0,
  x1: W.COLLISION_BOX_X1,
  y0: W.COLLISION_BOX_Y0,
  y1: W.COLLISION_BOX_Y1,
  bottom: W.COLLISION_BOX_BOTTOM,
  top: W.COLLISION_BOX_TOP,
};
const states = new WeakMap();
export function movingGridState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const read = (at) =>
      readStateByte(wram, at % MEMORY_BYTES) |
      (readStateByte(wram, (at + 1) % MEMORY_BYTES) << BYTE_BITS),
    write = (at, value) => {
      writeStateByte(wram, at % MEMORY_BYTES, value & BYTE_MASK);
      writeStateByte(wram, (at + 1) % MEMORY_BYTES, (value >>> BYTE_BITS) & BYTE_MASK);
    },
    field = (at) => ({
      enumerable: true,
      get: () => read(at),
      set: (value) => {
        write(at, value);
      },
    }),
    boxes = new Map(),
    nodes = new Map();
  state = Object.defineProperties(
    {
      readObject(offset, checked = false) {
        if (checked && OBJECT_LIST_FIELDS.draw + offset + 1 >= LOW_MIRROR_END)
          taskStop('object_slot_required', { base: OBJECT_LIST_FIELDS.draw, index: offset });
        return read(OBJECT_LIST_FIELDS.draw + offset);
      },
      readHead: (offset) => read(W.COLLISION_CELL_HEADS + offset),
      writeHead: (offset, value) => write(W.COLLISION_CELL_HEADS + offset, value),
      writeOwner: (offset, value) =>
        write(
          (W.COLLISION_BOX_OBJECT - MEMORY_BASE + (offset >>> OWNER_SHIFT)) % MEMORY_BYTES,
          value,
        ),
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          box = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(BOX_FIELDS).map(([name, base]) => [name, field(base + offset)]),
            ),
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
              boxOffset: field(W.COLLISION_NODE_BOX + offset),
              next: field(W.COLLISION_NODE_NEXT + offset),
            },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    Object.fromEntries(Object.entries(MOTION_FIELDS).map(([name, at]) => [name, field(at)])),
  );
  states.set(wram, state);
  return state;
}
