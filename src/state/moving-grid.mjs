// Moving collision grid and motion-pass workspace. Cells, boxes, nodes and owners
// index the collision owner (bounded over all rooms, collision.mjs). The motion
// pass arguments resolve to their owners or the scratch slots; its locals are the
// pass's own service words (service-words.mjs).
import { joinedWord, ownedByte, ownedField } from './named-fields.mjs';
import * as W from '../data/wram.mjs';
import {
  OBJECT_LIST_FIELDS,
  objectDrawList,
  objectListWordField,
  drawEntryInLowMirror,
} from './object-lists.mjs';
import { collisionField, collisionTable } from './collision.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const MOVING_GRID_LAYOUT = Object.freeze({
  cells: W.COLLISION_CELLS,
  firstBox: W.MOVING_BOX_FIRST,
  boxBytes: W.COLLISION_BOX_BYTES,
  coordinateMask: W.CELL_COORDINATE_MASK,
});
export const MOTION_FLAGS = Object.freeze({ halted: W.OBJECT_HALTED, inGrid: W.OBJECT_IN_GRID });
const OWNER_SHIFT = 2;
// frameBank is the animation pass's argument (object-motion.mjs sets it).
// The motion arguments: the scratch slots at 1A, 1D and A0, the object work clock sum
// (20) and the frame bank word at 40 (the object work stream bank and the low byte of
// the reload picture offset after it).
const MOTION_SLOTS = { x: 0x1a, y: 0x1d, nextNode: 0xa0 };
const motionLocals = serviceWords({
  columnX0: 0x3e,
  columnX1: 0x41,
  rowY0: 0x44,
  rowY1: 0x47,
  linkedBox: 0x4d,
  cell00: 0x50,
  cell11: 0x53,
  cell10: 0x56,
  cell01: 0x59,
});
const BOX_FIELDS = ['x0', 'x1', 'y0', 'y1', 'bottom', 'top'];
// Owner fields of the motion pass by name: [owner, field, index].
const OWNED_MOTION_FIELDS = {
  staticNodeEnd: [collisionTable, 'staticNodeEnd'],
};
const states = new WeakMap();
export function movingGridState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const field = (name, offset) => collisionField(wram, name, offset),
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
    {
      ...Object.fromEntries(
        Object.entries(MOTION_SLOTS).map(([name, at]) => [name, scratchSlotField(wram, at)]),
      ),
      boxOffset: ownedField(wram, objectWork, 'clockSum'),
      frameBank: joinedWord(
        ownedField(wram, objectWork, 'streamBank'),
        ownedByte(wram, objectWork, 'reloadPictureOffset', 0, 0),
      ),
      ...motionLocals(wram),
      ...Object.fromEntries(
        Object.entries(OWNED_MOTION_FIELDS).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      // The draw list's last index (object-lists.mjs names its owner).
      lastIndex: objectListWordField(wram, OBJECT_LIST_FIELDS.lastDraw),
    },
  );
  states.set(wram, state);
  return state;
}
