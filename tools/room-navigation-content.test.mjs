import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  sightBox,
  sightBoxCount,
  waypointWord,
  pointListWord,
} from '../src/content/room-lists.mjs';
import { roomListRecord } from '../src/content/room-records.mjs';
import { findRoomLists } from '../src/game/room-entry.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { loadRoomEdit, roomListCursor, roomListToken } from './room-content-harness.mjs';
import { cameraBoundsContent, exceptionalCameraLimit } from '../src/content/camera-bounds.mjs';

const cursor = (at) => roomListCursor(cartridge.gameContent, at),
  address = (at) => roomListToken(cartridge.gameContent, at);

test('room list discovery follows loaded successors and preserves every cursor publication', () => {
  for (const header of cartridge.gameContent.roomLayout.headers) {
    const raw = new VmMemory(cartridge.rom, undefined, null),
      loaded = new VmMemory(cartridge.rom, undefined, null);
    loaded.gameContent = structuredClone(cartridge.gameContent);
    const first = header + 5 + raw.read8(header + 4) * 6,
      scripts = first + 1 + raw.read8(first) * 12;
    loaded.read8 = () => {
      throw Error('room image read');
    };
    const results = [raw, loaded].map((mem) => {
      const state = roomTransitionState(mem.wram);
      for (const pointer of [state.scriptList, state.points, state.sight])
        pointer.bank = scripts >>> 16;
      state.scriptList.offset = mem === raw ? scripts : cursor(scripts);
      findRoomLists(mem, mem.wram);
      return [state.points.address, state.sight.address];
    });
    assert.deepEqual(results[1].map(address), results[0]);
  }
});

test('exceptional room discovery wraps offsets inside the published bank', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = roomTransitionState(mem.wram),
    reads = [];
  for (const pointer of [state.scriptList, state.points, state.sight]) pointer.bank = 0x9a;
  state.scriptList.offset = 0xffff;
  mem.read8 = (at) => (reads.push(at), 1);
  findRoomLists(mem, mem.wram);
  assert.deepEqual(reads, [0x9affff, 0x9a000e, 0x9a001d]);
  assert.deepEqual([state.points.offset, state.sight.offset], [0x1d, 0x24]);
});

test('all room sight boxes and points traverse loaded lists without image reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  for (const header of mem.gameContent.roomLayout.headers) {
    let at = header + 5 + raw.read8(header + 4) * 6;
    for (const bytes of [12, 14, 14]) at += 1 + raw.read8(at) * bytes;
    const points = raw.read8(at),
      token = cursor(at);
    assert.equal(roomListRecord(mem, token).name, 'points');
    for (let n = 0; n < points; n++)
      for (const field of ['x', 'y', 'height']) {
        const point = roomListRecord(mem, token).entries[n];
        assert.equal(Array.isArray(point), false);
        assert.equal(point[field], waypointWord(raw, at, n, field));
        assert.equal(waypointWord(mem, token, n, field), waypointWord(raw, at, n, field));
        assert.equal(pointListWord(mem, token, n, field), pointListWord(raw, at, n, field));
      }
    at += 1 + points * 6;
    const sight = cursor(at);
    assert.equal(sightBoxCount(mem, sight), sightBoxCount(raw, at));
    for (let n = 0; n < raw.read8(at); n++) {
      assert.deepEqual(sightBox(mem, sight, n), sightBox(raw, at, n));
      assert.equal(sightBox(mem, sight, n), roomListRecord(mem, sight).entries[n]);
    }
  }
});

test('validated point edits share named room and list records through worker cloning', async () => {
  const edited = await loadRoomEdit(({ rooms }) => {
    rooms.find((room) => room.points.length).points[0] = [0, 0xffff, 0x8000];
  });
  const gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    raw = new VmMemory(edited.rom, undefined, null),
    index = gameContent.roomData.rooms.findIndex((room) => room.points.length),
    room = gameContent.roomData.rooms[index],
    list = [...gameContent.roomLayout.lists].find(([, list]) => list.entries === room.points)[0],
    at = roomListToken(gameContent, list),
    point = room.points[0];
  assert.deepEqual(point, { x: 0, y: 0xffff, height: 0x8000 });
  assert.equal(roomListRecord(mem, list).entries[0], point);
  for (const field of ['x', 'y', 'height'])
    assert.equal(waypointWord(mem, list, 0, field), waypointWord(raw, at, 0, field));
  for (const index of [-1, 0.5, '0', room.points.length, 0x2000, 0xffff])
    for (const query of [waypointWord, pointListWord]) {
      const reads = [],
        read8 = (at) => (reads.push(at), at & 255),
        actual = query({ gameContent, read8 }, list, index, 'height'),
        addresses = [...reads];
      reads.length = 0;
      assert.equal(actual, query({ read8 }, at, index, 'height'));
      assert.deepEqual(reads, addresses);
    }
});

test('validated spatial edits reach shared worker records without retaining source arrays', async () => {
  const edited = await loadRoomEdit(({ rooms }) => {
    rooms.find((room) => room.sight.length).sight[0] = [0, 0xffff, 123, 42, 0, 0xffff];
    rooms.find((room) => room.camera).camera = [0, 0xffff, 0x8000, 0];
  });
  const gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    raw = new VmMemory(edited.rom, undefined, null);
  for (const [token, list] of gameContent.roomLayout.lists) {
    if (list.name !== 'sight') continue;
    list.entries.forEach((box, n) => {
      assert.equal(Array.isArray(box), false);
      assert.deepEqual(
        sightBox(mem, token, n),
        sightBox(raw, roomListToken(gameContent, token), n),
      );
    });
  }
  for (const [n, room] of gameContent.roomLayout.rooms.entries()) {
    const token = (gameContent.roomLayout.cameras[n] & ~0xffff) | (n + 1);
    if (!room.camera) {
      assert.equal(cameraBoundsContent(mem, token), undefined);
      assert.equal(exceptionalCameraLimit(mem, token, 'minimumA'), 0xffff);
      assert.throws(() => exceptionalCameraLimit(mem, token, 'maximumA'), /image read/);
      continue;
    }
    assert.equal(Array.isArray(room.camera), false);
    assert.equal(cameraBoundsContent(mem, token), room.camera);
    for (const field of ['minimumA', 'maximumA', 'minimumB', 'maximumB'])
      assert.equal(
        room.camera[field],
        exceptionalCameraLimit(raw, gameContent.roomLayout.cameras[n] - 1, field),
      );
  }
});

test('point and sight edits reach queries, and exceptional indices retain raw reads', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    rooms = gameContent.roomData.rooms,
    pi = rooms.findIndex((room) => room.points.length),
    si = rooms.findIndex((room) => room.sight.length),
    mem = {
      gameContent,
      read8: () => {
        throw new Error('raw boundary');
      },
    };
  rooms[pi].points[0].x = 1234;
  rooms[si].sight[0].x0 = 5678;
  const token = (index, name) => {
    for (let at = rooms[index].lists; ;) {
      const record = roomListRecord(mem, at);
      if (record.name === name) return at;
      at = record.next;
    }
  };
  const pointToken = token(pi, 'points'),
    sightToken = token(si, 'sight');
  assert.equal(waypointWord(mem, pointToken, 0, 'x'), 1234);
  assert.equal(sightBox(mem, sightToken, 0).x0, 5678);
  assert.throws(() => waypointWord(mem, pointToken, 0x2000, 'x'), /raw boundary/);
  assert.throws(() => sightBox(mem, sightToken, rooms[si].sight.length), /raw boundary/);
});
