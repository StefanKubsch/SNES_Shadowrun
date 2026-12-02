// Independent collision state for the live loop. Legacy offsets are confined to
// this schema and the byte boundary, also used by the diagnostic projection.
// Spans end at the next original table: 268 twelve-byte boxes and 1072 nodes.
// Owners are words three bytes apart (box offset / 4), including odd addresses.
// Run-time indices are bounded over all rooms; outside a field the task stops.
import {
  COLLISION_CELL_HEADS,
  COLLISION_NODE_BOX,
  COLLISION_NODE_NEXT,
  COLLISION_BOX_X0,
  COLLISION_BOX_Y0,
  COLLISION_BOX_BOTTOM,
  COLLISION_BOX_X1,
  COLLISION_BOX_Y1,
  COLLISION_BOX_TOP,
  COLLISION_BOX_OBJECT,
  COLLISION_CELLS,
  COLLISION_BOX_BYTES,
  STATIC_CELL_HEADS,
  STATIC_BOX_END,
  STATIC_NODE_END,
} from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { indexedField } from './named-fields.mjs';

const BOXES = (COLLISION_NODE_BOX - COLLISION_BOX_X0) / COLLISION_BOX_BYTES,
  NODES = (COLLISION_NODE_NEXT - COLLISION_NODE_BOX) / 2;
const field = (base, count = 1, stride = 2) => Object.freeze({ base, count, bytes: 2, stride });
export const COLLISION_FIELDS = Object.freeze({
  staticBoxEnd: field(STATIC_BOX_END),
  staticNodeEnd: field(STATIC_NODE_END),
  staticHeads: field(STATIC_CELL_HEADS, COLLISION_CELLS),
  movingHeads: field(COLLISION_CELL_HEADS, COLLISION_CELLS),
  x0: field(COLLISION_BOX_X0, BOXES, COLLISION_BOX_BYTES),
  y0: field(COLLISION_BOX_Y0, BOXES, COLLISION_BOX_BYTES),
  bottom: field(COLLISION_BOX_BOTTOM, BOXES, COLLISION_BOX_BYTES),
  x1: field(COLLISION_BOX_X1, BOXES, COLLISION_BOX_BYTES),
  y1: field(COLLISION_BOX_Y1, BOXES, COLLISION_BOX_BYTES),
  top: field(COLLISION_BOX_TOP, BOXES, COLLISION_BOX_BYTES),
  owners: field(COLLISION_BOX_OBJECT - 0x7e0000, BOXES, COLLISION_BOX_BYTES / 4),
  nodeBoxes: field(COLLISION_NODE_BOX, NODES),
  nodeNext: field(COLLISION_NODE_NEXT, NODES),
});
const owner = workOwner(COLLISION_FIELDS);
export const collisionTable = owner.table,
  detachCollisionStorage = owner.detach,
  collisionByte = owner.byte,
  setCollisionByte = owner.setByte;

// A collision field at a run-time box, node or cell index, given as the original byte
// offset into the field. The capacity audit (tools/collision-capacity-audit.test.mjs)
// builds every room's grid: static boxes end before the first moving box, and static
// plus moving nodes stay inside the node field, so every reachable index lies inside
// its field. An index outside it, or an unaligned offset, stops the task.
export function collisionField(wram, name, offset) {
  return indexedField(
    wram,
    COLLISION_FIELDS,
    collisionTable,
    name,
    offset / COLLISION_FIELDS[name].stride,
  );
}
