import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { loadRoomEdit, roomListToken } from './room-content-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  roomEntryContent,
  roomEntryHeader,
  roomHeaderToken,
  roomHeaderContent,
  roomHeaderAddress,
} from '../src/content/room-entry.mjs';
import { decodeReference } from '../src/content/reference-codec.mjs';

// The published header of room n: its bank and its index from 1.
const published = (layout, n) => (layout.headers[n] & ~0xffff) | (n + 1);
import { roomFacingDirection } from '../src/content/room-facing.mjs';
import {
  roomActorList,
  roomActorCount,
  roomActorAt,
  roomActorsEnd,
} from '../src/content/room-actors.mjs';
import {
  cameraBoundsContent,
  exceptionalCameraLimit,
  roomCameraBox,
} from '../src/content/camera-bounds.mjs';

test('all room entries, actors and camera bounds match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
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
    assert.equal(actual, roomData.entries[index]);
    assert.equal('z' in actual, false);
    for (const field of ['direction', 'x', 'y', 'height'])
      assert.deepEqual(actual[field], expected[field], `entry ${index}, ${field}`);
    assert.equal(
      roomHeaderAddress(mem, roomEntryHeader(mem, index)),
      roomHeaderAddress(raw, roomEntryHeader(raw, index)),
    );
    assert.equal(
      decodeReference(roomLayout.references, roomHeaderToken(mem, index)),
      roomHeaderToken(raw, index),
    );
    assert.equal(roomFacingDirection(mem, index), roomFacingDirection(raw, index));
  }
  for (let index = 0; index < roomData.rooms.length; index++) {
    const header = published(roomLayout, index),
      address = roomLayout.headers[index];
    assert.equal(roomHeaderAddress(mem, header), address);
    assert.equal(roomHeaderContent(mem, header), roomData.rooms[index]);
    assert.equal(roomCameraBox(mem, header), index + 1);
    for (const field of ['scene', 'music', 'cameraToken'])
      assert.equal(
        roomHeaderContent(mem, header)[field],
        roomHeaderContent(raw, address)[field],
        `room ${index}, ${field}`,
      );
    const actual = roomActorList(mem, header),
      expected = roomActorList(raw, address);
    const count = roomActorCount(mem, actual);
    assert.equal(actual, roomData.rooms[index]);
    assert.equal(count, roomActorCount(raw, expected));
    assert.equal(
      roomListToken(mem.gameContent, (address & ~0xffff) | roomActorsEnd(mem, actual, count)),
      (address & ~0xffff) | roomActorsEnd(raw, expected, roomActorCount(raw, expected)),
    );
    for (let actor = 0; actor < count; actor++) {
      const placement = roomActorAt(mem, actual, actor);
      assert.equal(placement, actual.actors[actor]);
      assert.deepEqual(placement, roomActorAt(raw, expected, actor));
      assert.equal('flags' in placement || 'actor' in placement, false);
    }
    const camera = roomLayout.cameras[index] - 1,
      box = (camera & ~0xffff) | (index + 1),
      bounds = cameraBoundsContent(mem, box);
    assert.equal(roomCameraBox(raw, address), camera & 0xffff);
    const fields = roomData.rooms[index].camera
      ? ['minimumA', 'maximumA', 'minimumB', 'maximumB']
      : ['minimumA'];
    for (const field of fields)
      assert.equal(
        bounds ? bounds[field] : exceptionalCameraLimit(mem, box, field),
        exceptionalCameraLimit(raw, camera, field),
      );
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
  assert.equal(
    roomActorAt(mem, roomActorList(mem, published(gameContent.roomLayout, 0)), 0).x,
    456,
  );
  assert.throws(() => roomEntryContent(mem, 0xffff).direction, /byte boundary/);
  assert.throws(() => roomHeaderToken(mem, 0xffff), /word boundary/);
  assert.throws(
    () => roomActorAt(mem, roomActorList(mem, published(gameContent.roomLayout, 0)), 999),
    /byte boundary/,
  );
  assert.equal(cameraBoundsContent(mem, 1), undefined);
  assert.throws(() => exceptionalCameraLimit(mem, 1, 'minimumA'), /byte boundary/);
});

test('validated room indexes follow edited placement sizes through worker cloning', async () => {
  const edited = await loadRoomEdit((asset) => {
    asset.rooms[0].actors.pop();
    asset.rooms[1].music = 37;
  });
  const content = structuredClone(edited.gameContent),
    address = content.roomLayout.headers[1],
    header = published(content.roomLayout, 1),
    mem = { gameContent: content, read8: () => assert.fail('image read') },
    raw = new VmMemory(edited.rom, undefined, null);
  assert.equal(address, cartridge.gameContent.roomLayout.headers[1] - 6);
  assert.equal(roomHeaderAddress(mem, header), address);
  assert.equal(roomHeaderContent(mem, header), content.roomData.rooms[1]);
  assert.equal(roomHeaderContent(mem, header).music, 37);
  assert.equal(roomHeaderContent(mem, header).cameraToken, raw.read16(address + 2));
});

test('edited entrance records share their loaded fields and keep scalar header identities', async () => {
  const edited = await loadRoomEdit(({ entries }) => {
    Object.assign(entries[0], { room: 1, direction: 255, x: 0, y: 0xffff, z: 0x8000 });
    entries[1].room = null;
  });
  const gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    raw = new VmMemory(edited.rom, undefined, null),
    entry = roomEntryContent(mem, 0);
  assert.equal(entry, gameContent.roomData.entries[0]);
  assert.deepEqual([entry.direction, entry.x, entry.y, entry.height], [255, 0, 0xffff, 0x8000]);
  for (const index of [0, 1])
    assert.equal(
      roomHeaderAddress(mem, roomEntryHeader(mem, index)),
      roomHeaderAddress(raw, roomEntryHeader(raw, index)),
    );
  assert.equal(roomEntryHeader(mem, 0), published(gameContent.roomLayout, 1));
  assert.equal(roomEntryHeader(mem, 1), 0x9affff);
  assert.equal('headerLocation' in entry, false);
  const replacement = structuredClone(gameContent);
  replacement.roomData.entries[0].x = 123;
  mem.gameContent = replacement;
  assert.equal(roomEntryContent(mem, 0).x, 123);
  assert.equal(entry.x, 0);
});

test('room placement records retain edits, shared identities and captured room ownership', async () => {
  const edited = await loadRoomEdit(({ rooms }) => {
    Object.assign(rooms[0].actors[0], { x: 0x7ff, y: 0, flags: 0x3ff, actor: 0 });
  });
  const gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    raw = new VmMemory(edited.rom, undefined, null),
    header = published(gameContent.roomLayout, 0),
    address = gameContent.roomLayout.headers[0],
    room = roomActorList(mem, header),
    placement = roomActorAt(mem, room, 0);
  assert.equal(placement, gameContent.roomData.rooms[0].actors[0]);
  assert.deepEqual(placement, { x: 0x7ff, y: 0, height: 0x3ff, number: 0 });
  assert.deepEqual(placement, roomActorAt(raw, roomActorList(raw, address), 0));
  const replacement = structuredClone(gameContent);
  replacement.roomData.rooms[0].actors[0].x = 123;
  mem.gameContent = replacement;
  assert.equal(roomActorAt(mem, room, 0), placement);
  assert.equal(roomActorAt(mem, roomActorList(mem, header), 0).x, 123);
  for (const index of [-1, 0.5, '0', room.actors.length]) {
    const reads = [],
      byte = (at) => (reads.push(at), at & 255);
    mem.read8 = byte;
    const actual = roomActorAt(mem, room, index),
      addresses = [...reads];
    reads.length = 0;
    assert.deepEqual(actual, roomActorAt({ read8: byte }, { headerToken: address }, index));
    assert.deepEqual(reads, addresses);
    assert.equal(reads.length, 6);
  }
});
