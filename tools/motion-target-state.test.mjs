import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import {
  moveToWaypoint,
  placeOnWaypoint,
  moveToPlayer,
  stopMotion,
} from '../src/game/motion-targets.mjs';
import { setActionAndDirection } from '../src/game/member-facing.mjs';

for (const detached of [false, true]) {
  test(`motion requests keep unused height reads and live waypoint cursors (${detached})`, () => {
    const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachObjectStorage(mem.wram);
    const points = roomTransitionState(mem.wram).points;
    points.offset = 0x8000;
    points.bank = 0x90;
    const read8 = mem.read8.bind(mem),
      read16 = mem.read16.bind(mem),
      accesses = [];
    // Each waypoint word: the low byte counts the words, the high byte 40 is scaled away.
    mem.read8 = (at) => {
      if (at >= 0x908000 && at < 0x90a000) {
        accesses.push(at);
        points.offset = 0x9000;
        return accesses.length % 2 ? (accesses.length + 1) / 2 : 0x40;
      }
      return read8(at);
    };
    mem.read16 = (at) => (at === 0x800cc2 ? 6 : read16(at));
    moveToWaypoint(mem, 0, 0);
    assert.deepEqual(accesses, [0x908001, 0x908002, 0x909003, 0x909004, 0x909005, 0x909006]);
    assert.equal(objectWord(mem, 'motionX', 0), 4);
    assert.equal(objectWord(mem, 'motionY', 0), 8);
    assert.equal(objectWord(mem, 'motionMode', 0), 1);
    assert.equal(objectWord(mem, 'motionActive', 0), 1);
    placeOnWaypoint(mem, 0, 0);
    assert.deepEqual(
      ['x', 'y', 'height'].map((field) => objectWord(mem, field, 0)),
      [16, 20, 24],
    );
    assert.equal(objectWord(mem, 'motionActive', 0), 0);
    assert.equal(moveToPlayer(mem, 0, true), 6);
    assert.equal(objectWord(mem, 'motionMode', 0), 0);
    assert.equal(objectWord(mem, 'motionX', 0), 0);
    assert.equal(objectWord(mem, 'motionY', 0), 6);
    stopMotion(mem, 0);
    assert.equal(objectWord(mem, 'motionActive', 0), 0);
  });

  test(`action and direction capture their arguments before action workspace overwrites (${detached})`, () => {
    const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachObjectStorage(mem.wram);
    const state = objectActionState(mem.wram);
    state.actorArgument = 0;
    state.actionArgument = 2;
    state.directionArgument = 6;
    setObjectWord(mem, 'selection', 0, 0xffff);
    setActionAndDirection(mem);
    assert.equal(state.actorArgument, 0);
    assert.equal(state.actionArgument, 6);
    assert.equal(objectWord(mem, 'direction', 0), 6);
  });
}
