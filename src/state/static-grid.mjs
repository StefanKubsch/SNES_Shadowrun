// Static collision boxes, linked nodes and cells over the independent collision
// owner, addressed by the original byte offsets (bounded over all rooms).
import { collisionField } from './collision.mjs';
import { servicePointer } from './service-pointers.mjs';
import { scratchSlots, scratchSlotField } from './scratch-slots.mjs';
import { ownedField } from './named-fields.mjs';
import { serviceWords } from './service-words.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { COLLISION_BOX_BYTES, COLLISION_CELLS, CELL_COORDINATE_MASK } from '../data/wram.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
export const STATIC_GRID_LAYOUT = Object.freeze({
  boxBytes: COLLISION_BOX_BYTES,
  lastCellOffset: COLLISION_CELLS * 2 - 2,
  coordinateMask: CELL_COORDINATE_MASK,
});
// The node cursor at A0 is shared with the moving grid; the static grid's list,
// box and cell locals are its own (service-words.mjs).
// The node cursor is the scratch slot at A0, shared with the moving grid.
const NEXT_NODE_SLOT = 0xa0;
const gridWords = serviceWords({
  columnX0: 0x3e,
  columnX1: 0x41,
  rowY0: 0x44,
  rowY1: 0x47,
  objectsLeft: 0x11,
  boxesLeft: 0x14,
  flipped: 0x17,
  x: 0x1a,
  y: 0x1d,
  z: 0x20,
  parts: 0x6b,
  listBoxesLeft: 0x5c,
  dataWord: 0x5f,
});
// The definition pointer: the scratch slot word at 0E and the slot tail at 10.
const DEFINITION_SLOT = 0x0e,
  OWNER_OFFSET_SHIFT = 2;
const BOX_FIELDS = ['x0', 'y0', 'bottom', 'x1', 'y1', 'top'];
const states = new WeakMap();
export function staticGridState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const boxes = new Map(),
    nodes = new Map(),
    heads = new Map();
  const at = (name, offset) => collisionField(wram, name, offset);
  const head = (offset) => {
    let access = heads.get(offset);
    if (!access) {
      access = at('staticHeads', offset);
      heads.set(offset, access);
    }
    return access;
  };
  const pointer = (at) => {
    const cursor = Object.defineProperties(
      {},
      { offset: scratchSlotField(wram, at), bank: ownedField(wram, scratchSlots, 'tail10') },
    );
    Object.defineProperty(cursor, 'address', {
      get: () => cursor.offset | (cursor.bank << WORD_BITS),
    });
    return cursor;
  };
  state = Object.defineProperties(
    {
      room: roomTransitionState(wram),
      definition: pointer(DEFINITION_SLOT),
      objects: servicePointer(wram, 'sceneObjects'),
      readHead: (offset) => head(offset).get(),
      writeHead: (offset, value) => head(offset).set(value),
      writeOwner(offset, value) {
        at('owners', offset >>> OWNER_OFFSET_SHIFT).set(value);
      },
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          const fields = Object.fromEntries(BOX_FIELDS.map((name) => [name, at(name, offset)]));
          // Owners are three bytes apart: the box's byte offset over four.
          fields.owner = at('owners', offset >>> OWNER_OFFSET_SHIFT);
          box = Object.defineProperties({}, fields);
          boxes.set(offset, box);
        }
        return box;
      },
      node(offset) {
        let node = nodes.get(offset);
        if (!node) {
          node = Object.defineProperties(
            {},
            { boxOffset: at('nodeBoxes', offset), next: at('nodeNext', offset) },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    {
      ...Object.fromEntries(
        Object.entries({ nextNode: NEXT_NODE_SLOT }).map(([name, at]) => [
          name,
          scratchSlotField(wram, at),
        ]),
      ),
      ...gridWords(wram),
      boxEnd: at('staticBoxEnd', 0),
      nodeEnd: at('staticNodeEnd', 0),
    },
  );
  states.set(wram, state);
  return state;
}
