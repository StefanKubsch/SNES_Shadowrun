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

test('all room sight boxes and points traverse loaded lists without image reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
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
      token = at;
    assert.equal(roomListRecord(mem, at).name, 'points');
    for (let n = 0; n < points; n++)
      for (const field of ['x', 'y', 'height']) {
        assert.equal(waypointWord(mem, token, n, field), waypointWord(raw, token, n, field));
        assert.equal(pointListWord(mem, token, n, field), pointListWord(raw, token, n, field));
      }
    at += 1 + points * 6;
    assert.equal(sightBoxCount(mem, at), sightBoxCount(raw, at));
    for (let n = 0; n < raw.read8(at); n++)
      assert.deepEqual(sightBox(mem, at, n), sightBox(raw, at, n));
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
  rooms[pi].points[0][0] = 1234;
  rooms[si].sight[0][0] = 5678;
  const token = (index, name) => {
    let at = gameContent.roomLayout.headers[index] + 5 + rooms[index].actors.length * 6;
    for (const bytes of [12, 14, 14, 6, 12]) {
      const record = roomListRecord(mem, at);
      if (record.name === name) return at;
      at += 1 + record.entries.length * bytes;
    }
  };
  const pointToken = token(pi, 'points'),
    sightToken = token(si, 'sight');
  assert.equal(waypointWord(mem, pointToken, 0, 'x'), 1234);
  assert.equal(sightBox(mem, sightToken, 0).x0, 5678);
  assert.throws(() => waypointWord(mem, pointToken, 0x2000, 'x'), /raw boundary/);
  assert.throws(() => sightBox(mem, sightToken, rooms[si].sight.length), /raw boundary/);
});
