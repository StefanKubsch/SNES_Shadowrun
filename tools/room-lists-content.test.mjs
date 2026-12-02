import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomListByte,
  roomListWord,
  sightBox,
  sightBoxCount,
  sightBoxEnd,
  waypointWord,
} from '../src/content/room-lists.mjs';
import { objectDefinitionByte, sceneObjectDefinition } from '../src/content/scenes.mjs';
import { OBJECT_TABLE } from '../src/data/object-types.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('room list words carry each byte into the next bank and wrap the long address', () => {
  const { reads, mem } = recorder();
  assert.equal(roomListWord(mem, 0x8bffff, 0), 0x00ff);
  assert.equal(roomListByte(mem, 0xffffff, 1), 0);
  assert.deepEqual(reads, [0x8bffff, 0x8c0000, 0x000000]);
});

test('sight boxes read the count, then x0, y0, x1, y1 and height in order', () => {
  const { reads, mem } = recorder();
  sightBoxCount(mem, 0x7f2000);
  const box = sightBox(mem, 0x7f2000, 1);
  assert.deepEqual(Object.keys(box), ['x0', 'y0', 'x1', 'y1', 'height']);
  assert.deepEqual(
    reads,
    [0, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24].map((n) => 0x7f2000 + n),
  );
  assert.equal(sightBoxEnd(1), 25);
});

test('waypoint words keep the original entry arithmetic and the word wrap', () => {
  const { reads, mem } = recorder();
  waypointWord(mem, 0x8c1000, 2, 'x');
  waypointWord(mem, 0x8c1000, 2, 'height');
  // 2 * 8 - 2 - 2 = 12; x at 13, height at 17.
  assert.deepEqual(reads, [0x8c100d, 0x8c100e, 0x8c1011, 0x8c1012]);
  reads.length = 0;
  // waypoint 2000: 10000 masks to 0, 0 - 2000 borrows; E000 - 2000 - 1 = BFFF, x at C000.
  waypointWord(mem, 0x8c1000, 0x2000, 'x');
  assert.deepEqual(reads, [0x8cd000, 0x8cd001]);
});

test('object definitions use the doubled type bits and long definition bytes', () => {
  const { reads, mem } = recorder();
  sceneObjectDefinition(mem, 0x1234 << 1);
  objectDefinitionByte(mem, 0x8affff, 1);
  assert.deepEqual(reads, [OBJECT_TABLE + 0x2468, OBJECT_TABLE + 0x2469, 0x8b0000]);
});
