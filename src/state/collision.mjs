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
  TILE_CACHE_KEYS,
  TILE_CACHE_NEXT,
  TILE_CACHE_DATA,
} from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { indexedField } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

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

// The scene build's tile stream cache (scene-tile-cache.mjs) uses this owner's storage
// before the room builds its collision grid: one link word per entry from the static
// box end on, one key word per entry, then 128 data bytes per entry over the heads,
// boxes and nodes. One owner holds both uses in turn; the grid build replaces the
// cache. A tile cache byte outside the owner's fields stops the task.
const TILE_CACHE = Object.freeze({
  links: TILE_CACHE_NEXT,
  keys: TILE_CACHE_KEYS,
  data: TILE_CACHE_DATA,
});
function storageByte(wram, at) {
  const value = owner.byte(wram, at);
  return value ?? taskStop('state_index_open', { name: 'tileCache', index: at });
}
function setStorageByte(wram, at, value) {
  if (!owner.setByte(wram, at, value))
    taskStop('state_index_open', { name: 'tileCache', index: at });
}
// A byte of a tile cache table (links, keys or data) at a byte offset.
export const tileCacheByte = (wram, table, offset) => storageByte(wram, TILE_CACHE[table] + offset);
export const setTileCacheByte = (wram, table, offset, value) =>
  setStorageByte(wram, TILE_CACHE[table] + offset, value & BYTE_MASK);
export const tileCacheWord = (wram, table, offset) =>
  tileCacheByte(wram, table, offset) | (tileCacheByte(wram, table, offset + 1) << BYTE_BITS);
export function setTileCacheWord(wram, table, offset, value) {
  setTileCacheByte(wram, table, offset, value);
  setTileCacheByte(wram, table, offset + 1, value >>> BYTE_BITS);
}
