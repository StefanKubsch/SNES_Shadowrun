// Static collision boxes, linked nodes and cells over the independent collision
// owner. Byte offsets, unaligned fields and overflow aliases remain in this bridge.
import { COLLISION_FIELDS, collisionTable } from './collision.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { roomTransitionState } from './room-transition.mjs';
import {
  COLLISION_BOX_BYTES,
  COLLISION_BOX_OBJECT,
  COLLISION_CELLS,
  CELL_COORDINATE_MASK,
} from '../data/wram.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
export const STATIC_GRID_LAYOUT = Object.freeze({
  boxBytes: COLLISION_BOX_BYTES,
  lastCellOffset: COLLISION_CELLS * 2 - 2,
  coordinateMask: CELL_COORDINATE_MASK,
});
const GRID_SCRATCH = {
  nextNode: 0xa0,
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
};
const GRID_POINTERS = { definition: 0x0e, objects: 0x77 },
  OWNER_OFFSET_SHIFT = 2;
const BOX_FIELDS = ['x0', 'y0', 'bottom', 'x1', 'y1', 'top'];
const states = new WeakMap();
export function staticGridState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    field = (name, index = 0) => stateField(raw, COLLISION_FIELDS, collisionTable, name, index),
    boxes = new Map(),
    nodes = new Map(),
    heads = new Map();
  const at = (name, offset) => {
    const layout = COLLISION_FIELDS[name],
      index = offset / layout.stride;
    return Number.isInteger(index) ? field(name, index) : workspaceWord(raw, layout.base + offset);
  };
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
      { offset: workspaceWord(raw, at), bank: scratchByte(wram, at + 2) },
    );
    Object.defineProperty(cursor, 'address', {
      get: () => cursor.offset | (cursor.bank << WORD_BITS),
    });
    return cursor;
  };
  state = Object.defineProperties(
    {
      room: roomTransitionState(wram),
      definition: pointer(GRID_POINTERS.definition),
      objects: pointer(GRID_POINTERS.objects),
      readHead: (offset) => head(offset).get(),
      writeHead: (offset, value) => head(offset).set(value),
      writeOwner(mem, offset, value) {
        // The long byte stores can carry beyond the state buffer into the bus.
        // Keep the actual memory interface and both byte writes on that path.
        const address = COLLISION_BOX_OBJECT + (offset >>> OWNER_OFFSET_SHIFT);
        mem.write8(address & LONG_MASK, value & BYTE_MASK);
        mem.write8((address + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
      },
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          const fields = Object.fromEntries(BOX_FIELDS.map((name) => [name, at(name, offset)]));
          // Owners are three bytes apart. The source rounds the byte offset down
          // before adding it, including for malformed unaligned box offsets.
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
        Object.entries(GRID_SCRATCH).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      boxEnd: field('staticBoxEnd'),
      nodeEnd: field('staticNodeEnd'),
    },
  );
  states.set(wram, state);
  return state;
}
