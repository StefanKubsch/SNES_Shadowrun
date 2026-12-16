import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomEntryContent,
  roomEntryHeader,
  roomHeaderToken,
  roomHeaderContent,
} from '../src/content/room-entry.mjs';
import { ROOM_TABLE } from '../src/data/rooms.mjs';
import { enterRoomSequence } from '../src/game/room-entry.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { gloveState } from '../src/state/glove.mjs';
import { cartridgeMemory } from './cartridge-harness.mjs';

test('scene selection observes a live header redirect during camera reads', () => {
  const mem = cartridgeMemory(),
    state = roomTransitionState(mem.wram),
    reads = [];
  gloveState(mem.wram).targetTag = 0xffff;
  const h = {
      a: {
        mem,
        tasks: { reset() {} },
        busRead() {
          return 0;
        },
        busWrite() {},
        // A sound player that takes every request (the scene stops the music).
        sound: new Proxy({}, { get: () => () => {} }),
      },
    },
    sequence = enterRoomSequence(h, {}, 0);
  sequence.next().value();
  state.header.bank = 0x7e;
  state.header.offset = 0xd000;
  const read8 = mem.read8.bind(mem);
  let redirected = false;
  mem.read8 = (at) => {
    if (at >= 0x7ed000 && at <= 0x7ee001) {
      reads.push(at);
      if (at === 0x7ed002) {
        state.header.offset = 0xe000;
        redirected = true;
      }
      return 0;
    }
    return read8(at);
  };
  for (let steps = 0; steps < 12 && !redirected; steps++) sequence.next().value();
  sequence.return();
  assert.equal(redirected, true);
  assert.deepEqual(reads, [0x7ed002, 0x7ed003, 0x7ee000, 0x7ee001]);
});

test('room entries retain the table carry, deferred reads and distinct query width', () => {
  for (const [room, offset] of [
    [0, 0],
    [1, 9],
    [0x1fff, 0x1ff7],
    [0x2000, 0x2001],
    [0xffff, 0xfff8],
  ]) {
    const reads = [],
      mem = {
        read8(at) {
          reads.push(['byte', at]);
          return at === ROOM_TABLE + offset ? 0x34 : 0x92;
        },
        read16(at) {
          reads.push(['word', at]);
          return 0xabcd;
        },
      },
      entry = roomEntryContent(mem, room);
    assert.deepEqual(reads, []);
    assert.equal(roomEntryHeader(mem, room), 0x9a9234);
    assert.equal(roomHeaderToken(mem, room), 0xabcd);
    assert.deepEqual(reads, [
      ['byte', ROOM_TABLE + offset],
      ['byte', ROOM_TABLE + offset + 1],
      ['word', ROOM_TABLE + offset],
    ]);
    reads.length = 0;
    assert.deepEqual(
      [entry.direction, entry.x, entry.y, entry.height],
      [0x92, 0x9292, 0x9292, 0x9292],
    );
    assert.deepEqual(
      reads.map(([, at]) => at - ROOM_TABLE - offset),
      [2, 3, 4, 5, 6, 7, 8],
    );
  }
});

test('room header fields preserve both bytes, long carry and live content failures', () => {
  const reads = [],
    mem = {
      read8(at) {
        reads.push(at);
        return at & 0xff;
      },
    };
  assert.equal(roomHeaderContent(mem, 0xffffff).scene, 0xff);
  assert.deepEqual(reads, [0xffffff, 0]);
  reads.length = 0;
  assert.equal(roomHeaderContent(mem, 0x99fffe).music, 0xff);
  assert.deepEqual(reads, [0x99ffff, 0x9a0000]);
  reads.length = 0;
  assert.equal(roomHeaderContent(mem, 0x99fffe).cameraToken, 0x100);
  assert.deepEqual(reads, [0x9a0000, 0x9a0001]);
  let value = 0x12;
  mem.read8 = () => value;
  const entry = roomEntryContent(mem, 0);
  assert.equal(entry.x, 0x1212);
  value = 0x34;
  assert.equal(entry.x, 0x3434);
  mem.read8 = (at) => {
    if (at === ROOM_TABLE + 4) throw new Error('position failed');
    return value;
  };
  assert.throws(() => entry.x, /position failed/);
});
