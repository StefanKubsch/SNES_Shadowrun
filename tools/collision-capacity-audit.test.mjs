// Capacity audit of the collision owner over every room. The static grid takes its
// boxes and nodes from room content without a capacity check; this audit builds the
// grid of each room through the lifted room path (scene load, actor list end, grid
// build) and shows that every box, node and owner index stays inside its field, with
// room for the moving boxes and nodes that follow each frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { loadSceneSequence } from '../src/game/scene-load.mjs';
import { buildCollisionGrid } from '../src/game/collision-grid.mjs';
import { drainNativeSequence } from '../src/system/sequence-runner.mjs';
import { COLLISION_FIELDS, collisionTable } from '../src/state/collision.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { roomEntryHeader, roomHeaderContent } from '../src/content/room-entry.mjs';
import { romOffset } from '../src/data/rom-bytes.mjs';
import { roomActorList, roomActorCount, roomActorsEnd } from '../src/content/room-actors.mjs';
import { OBJECT_SLOTS } from '../src/state/objects.mjs';
import { MOVING_BOX_FIRST, COLLISION_BOX_BYTES } from '../src/data/wram.mjs';
import { ROOM_ENTRIES } from '../src/data/rooms.mjs';
import { roomHeader } from './read-rooms.mjs';
import { WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';

const BOXES = COLLISION_FIELDS.x0.count,
  NODES = COLLISION_FIELDS.nodeBoxes.count,
  FIRST_MOVING_BOX = MOVING_BOX_FIRST / COLLISION_BOX_BYTES,
  // A moving box links into at most four distinct corner cells.
  MOVING_NODES = 4 * OBJECT_SLOTS;

// The distinct room headers of all room entries; an entry FFFF names no room.
function roomHeaders() {
  const read8 = (at) => cartridge.rom[romOffset(at)],
    headers = new Map();
  for (let room = 0; room < ROOM_ENTRIES; room++) {
    const address = roomHeader(read8, room);
    if (address !== null && !headers.has(address))
      headers.set(address, { room, bank: address >>> WORD_BITS, offset: address & WORD_MASK });
  }
  return [...headers.values()];
}

// Build one room's static grid as room entry does and return its box and node counts.
function buildRoomGrid({ room: entry }) {
  const mem = cartridgeMemory(new Uint8Array(0x20000)),
    header = roomEntryHeader(mem, entry),
    bank = header >>> WORD_BITS,
    offset = header & WORD_MASK;
  drainNativeSequence(loadSceneSequence({ a: { mem } }, roomHeaderContent(mem, header).scene));
  const room = roomTransitionState(mem.wram),
    actors = roomActorList(mem, header);
  room.header.bank = bank;
  room.header.offset = offset;
  room.actorsEnd.bank = bank;
  room.actorsEnd.offset = roomActorsEnd(mem, actors, roomActorCount(mem, actors));
  buildCollisionGrid(mem, mem.wram);
  const table = collisionTable(mem.wram),
    boxEnd = table.staticBoxEnd[0],
    nodeEnd = table.staticNodeEnd[0];
  assert.equal(boxEnd % COLLISION_BOX_BYTES, 0);
  assert.equal(nodeEnd % 2, 0);
  // Every linked node names a built box at a whole box offset.
  for (let node = 0; node < nodeEnd / 2; node++) {
    const box = table.nodeBoxes[node];
    assert.equal(box % COLLISION_BOX_BYTES, 0);
    assert.ok(box < boxEnd);
  }
  return { boxes: boxEnd / COLLISION_BOX_BYTES, nodes: nodeEnd / 2 };
}

test('every room keeps static and moving collision boxes and nodes inside the owner', () => {
  const headers = roomHeaders();
  assert.ok(headers.length > 100);
  let boxes = 0,
    nodes = 0;
  for (const header of headers) {
    const grid = buildRoomGrid(header);
    // Static boxes end before the first moving box, and moving boxes end inside the field.
    assert.ok(grid.boxes <= FIRST_MOVING_BOX, `room ${header.room}: ${grid.boxes} boxes`);
    // Moving nodes follow the static ones.
    assert.ok(grid.nodes + MOVING_NODES <= NODES, `room ${header.room}: ${grid.nodes} nodes`);
    boxes = Math.max(boxes, grid.boxes);
    nodes = Math.max(nodes, grid.nodes);
  }
  assert.ok(FIRST_MOVING_BOX + OBJECT_SLOTS <= BOXES);
  // The largest room (recorded in docs/READABLE-GAME.md); a change shows up here.
  assert.deepEqual({ rooms: headers.length, boxes, nodes }, { rooms: 189, boxes: 219, nodes: 338 });
});
