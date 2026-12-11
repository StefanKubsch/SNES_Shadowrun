import { loadRoomEdit, roomListCursor, roomListToken } from './room-content-harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { buildCollisionGrid } from '../src/game/collision-grid.mjs';
import { playerZonesSequence } from '../src/game/player-zones.mjs';
import { collisionTable } from '../src/state/collision.mjs';
import { staticGridState } from '../src/state/static-grid.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { mainLoopState } from '../src/state/main-loop.mjs';
import { setObjectWord } from '../src/state/objects.mjs';
import { roomListRecord } from '../src/content/room-records.mjs';

const memory = (gameContent) => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = gameContent;
  return mem;
};
const firstList = (index) =>
  cartridge.gameContent.roomLayout.headers[index] +
  5 +
  cartridge.gameContent.roomData.rooms[index].actors.length * 6;
const cursor = (address) => roomListCursor(cartridge.gameContent, address);
function forbidRoomReads(mem) {
  const read8 = mem.read8.bind(mem);
  mem.read8 = (address) => {
    assert.ok(address < 0x998000 || address >= 0x9b0000, 'room image read');
    return read8(address);
  };
}

test('every room collision list builds the same boxes and grid without room image reads', () => {
  for (let index = 0; index < cartridge.gameContent.roomData.rooms.length; index++) {
    const raw = memory(),
      loaded = memory(cartridge.gameContent);
    for (const mem of [raw, loaded]) {
      const state = staticGridState(mem.wram),
        list = mem === raw ? firstList(index) : cursor(firstList(index));
      state.objects.bank = 0x7e;
      state.objects.offset = 0x5000; // Two empty scene object lists.
      state.room.actorsEnd.bank = list >>> 16;
      state.room.actorsEnd.offset = list & 65535;
    }
    forbidRoomReads(loaded);
    buildCollisionGrid(raw, raw.wram);
    buildCollisionGrid(loaded, loaded.wram);
    assert.deepEqual(collisionTable(loaded.wram), collisionTable(raw.wram), `room ${index}`);
  }
});

function scriptsAt(index, position, loaded, checkExits = false) {
  const gameContent = {
      ...cartridge.gameContent,
      roomData: {
        ...cartridge.gameContent.roomData,
        rooms: [...cartridge.gameContent.roomData.rooms],
      },
    },
    mem = memory(loaded ? gameContent : undefined),
    room = roomTransitionState(mem.wram),
    scriptCursor = roomListRecord({ gameContent }, cursor(firstList(index))).next,
    list = loaded ? scriptCursor : roomListToken(gameContent, scriptCursor),
    exit = roomListToken(gameContent, roomListRecord({ gameContent }, scriptCursor).next);
  // Isolate script-zone traversal; exits are checked separately by golden traces.
  if (!checkExits)
    gameContent.roomData.rooms[index] = { ...gameContent.roomData.rooms[index], exits: [] };
  room.room = 0xffff;
  room.scriptList.bank = list >>> 16;
  room.scriptList.offset = list & 65535;
  room.playerObject = 0;
  ['x', 'y', 'height'].forEach((name, n) => setObjectWord(mem, name, 0, position[n] * 4));
  const read8 = mem.read8.bind(mem),
    scripts = [];
  mem.read8 = (address) => (!checkExits && address === exit ? 0 : read8(address));
  if (loaded) forbidRoomReads(mem);
  const zones = {},
    a = { mem, tasks: { append: (script) => (scripts.push(script), 0) } };
  for (const step of playerZonesSequence({ a }, [], zones)) {
    step();
    if (room.room !== 0xffff) break;
  }
  const state = mainLoopState(mem);
  return {
    scripts,
    target: room.room,
    changed: zones.changed,
    count: state.zone.count,
    index: state.zone.listIndex,
  };
}

test('all script zones retain inclusive limits and miss decisions without room image reads', () => {
  cartridge.gameContent.roomData.rooms.forEach((room, index) => {
    for (const { box } of room.scripts)
      for (const position of [box.slice(0, 3), box.slice(3), [box[0] - 1, box[1], box[2]]])
        assert.deepEqual(scriptsAt(index, position, true), scriptsAt(index, position, false));
  });
});

test('all exit zones select the same first matching room at inclusive boundaries', () => {
  cartridge.gameContent.roomData.rooms.forEach((room, index) => {
    for (const { box } of room.exits)
      for (const position of [box.slice(0, 3), box.slice(3), [box[0] - 1, box[1], box[2]]])
        assert.deepEqual(
          scriptsAt(index, position, true, true),
          scriptsAt(index, position, false, true),
        );
  });
});

test('edited room boxes and a zero script reference are authoritative', async () => {
  const edited = await loadRoomEdit((asset) => {
    asset.rooms[0].boxes = [[0, 0, 0, 1, 1, 1]];
    asset.rooms[0].scripts = [{ box: [0, 0, 0, 1, 1, 1], script: 0 }];
    asset.rooms[0].exits = [];
  });
  const gameContent = structuredClone(edited.gameContent),
    index = 0;
  const mem = memory(gameContent),
    grid = staticGridState(mem.wram),
    list = roomListCursor(gameContent, firstList(index));
  grid.objects.bank = 0x7e;
  grid.objects.offset = 0x5000;
  grid.room.actorsEnd.bank = list >>> 16;
  grid.room.actorsEnd.offset = list & 65535;
  forbidRoomReads(mem);
  buildCollisionGrid(mem, mem.wram);
  assert.equal(collisionTable(mem.wram).staticBoxEnd[0], 24);
  assert.equal(collisionTable(mem.wram).x1[0], 1);
  grid.room.scriptList.bank = list >>> 16;
  grid.room.playerObject = 0;
  const scripts = [];
  for (const step of playerZonesSequence(
    { a: { mem, tasks: { append: (n) => (scripts.push(n), 0) } } },
    [],
  ))
    step();
  assert.deepEqual(scripts, [0]);
});
