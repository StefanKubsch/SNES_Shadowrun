import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  roomEntryContent,
  roomHeaderToken,
  roomScene,
  roomMusic,
  roomCameraBox,
} from '../src/content/room-entry.mjs';
import { roomFacingDirection } from '../src/content/room-facing.mjs';
import { roomActorList } from '../src/content/room-actors.mjs';
import { cameraBoundsContent } from '../src/content/camera-bounds.mjs';

test('all room entries, actors and camera bounds match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
      read16() {
        throw Error('address read');
      },
    },
    { roomData, roomLayout } = mem.gameContent;
  for (let index = 0; index < roomData.entries.length; index++) {
    const actual = roomEntryContent(mem, index),
      expected = roomEntryContent(raw, index);
    for (const field of ['headerLocation', 'direction', 'x', 'y', 'height'])
      assert.deepEqual(actual[field], expected[field], `entry ${index}, ${field}`);
    assert.equal(roomHeaderToken(mem, index), roomHeaderToken(raw, index));
    assert.equal(roomFacingDirection(mem, index), roomFacingDirection(raw, index));
  }
  for (let index = 0; index < roomData.rooms.length; index++) {
    const header = roomLayout.headers[index];
    for (const query of [roomScene, roomMusic, roomCameraBox])
      assert.equal(query(mem, header), query(raw, header), `room ${index}, ${query.name}`);
    const actual = roomActorList(mem, header),
      expected = roomActorList(raw, header);
    assert.equal(actual.count, expected.count);
    assert.equal(actual.after(actual.count), expected.after(expected.count));
    for (let actor = 0; actor < actual.count; actor++)
      assert.deepEqual(actual.at(actor), expected.at(actor));
    const camera = roomLayout.cameras[index] - 1,
      bounds = cameraBoundsContent(mem, camera),
      rawBounds = cameraBoundsContent(raw, camera);
    const fields = roomData.rooms[index].camera
      ? ['minimumA', 'maximumA', 'minimumB', 'maximumB']
      : ['minimumA'];
    for (const field of fields) assert.equal(bounds[field], rawBounds[field]);
  }
});

test('room records are authoritative and invalid cursors still reach their byte boundary', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    mem = {
      gameContent,
      read8() {
        throw Error('byte boundary');
      },
      read16() {
        throw Error('word boundary');
      },
    };
  gameContent.roomData.entries[0].x = 123;
  gameContent.roomData.rooms[0].actors[0].x = 456;
  assert.equal(roomEntryContent(mem, 0).x, 123);
  assert.equal(roomActorList(mem, gameContent.roomLayout.headers[0]).at(0).x, 456);
  assert.throws(() => roomEntryContent(mem, 0xffff).direction, /byte boundary/);
  assert.throws(() => roomHeaderToken(mem, 0xffff), /word boundary/);
  assert.throws(
    () => roomActorList(mem, gameContent.roomLayout.headers[0]).at(999),
    /byte boundary/,
  );
  assert.throws(() => cameraBoundsContent(mem, 1).minimumA, /byte boundary/);
});
