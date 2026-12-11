import test from 'node:test';
import assert from 'node:assert/strict';
import { objectLifecycleTarget } from '../src/state/object-lifecycle-targets.mjs';
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../src/state/object-lifecycle.mjs';
import { objectEntry } from '../src/state/object-entries.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { haltObject } from '../src/game/object-halt.mjs';
import { releaseObjectGraphics } from '../src/game/object-release.mjs';
import * as W from '../src/data/wram.mjs';

test('lifecycle records follow late owners and keep explicit and service memories separate', () => {
  const mem = { wram: new Uint8Array(0x20000) },
    other = { wram: new Uint8Array(0x20000) },
    services = { mem, dataBank: 0x80 },
    target = objectLifecycleTarget(mem, services, 2);
  assert.equal(objectLifecycleState(mem, services).object(2), target);
  target.kind = 7;
  target.flags = 0x80;
  detachObjectStorage(mem.wram);
  mem.wram.fill(0xee, W.OBJECT_KIND, W.OBJECT_KIND + 4);
  assert.equal(target.kind, 7);
  target.kind = -2;
  assert.equal(objectEntry(mem.wram, 1).kind, 0xfffe);
  services.mem = other;
  detachObjectStorage(other.wram);
  target.flags = 0x1234;
  assert.equal(target.flags, 0x1234);
  assert.equal(objectEntry(other.wram, 1).flags, 0x1234);
  assert.equal(objectEntry(mem.wram, 1).flags, 0x80);
  assert.equal(target.kind, 0xfffe);
  assert.equal(mem.wram[W.OBJECT_KIND + 2], 0xee);
  assert.notEqual(objectLifecycleTarget(mem, { mem }, 2), target);
  assert.notEqual(
    objectLifecycleTarget(mem, services, 0xffff),
    objectLifecycleTarget(mem, services, 0xffff),
  );
});

test('an unusual halt target resolves the caller bank again after its flags read', () => {
  const calls = [],
    slot = 0xffff,
    mem = {
      wram: new Uint8Array(0x20000),
      read16(at) {
        calls.push(['read', at]);
        if (at === 0x800000 + W.OBJECT_FLAGS + slot) {
          services.dataBank = 0x7f;
          return 0x80;
        }
        assert.equal(at, 0x7f0000 + W.OBJECT_TASK + slot);
        return 0xffff;
      },
      write16(at, value) {
        calls.push(['write', at, value]);
      },
    },
    services = { mem, dataBank: 0x80 };
  Object.defineProperty(services, 'tasks', {
    get() {
      throw new Error('no task');
    },
  });
  haltObject(services, slot);
  assert.deepEqual(calls, [
    ['read', 0x800000 + W.OBJECT_FLAGS + slot],
    ['write', 0x7f0000 + W.OBJECT_FLAGS + slot, 0x80 | LIFECYCLE_FLAGS.halted],
    ['read', 0x7f0000 + W.OBJECT_TASK + slot],
  ]);
});

for (const failAt of [null, 7])
  test(`graphics records retain mixed access paths and partial write order (${failAt})`, () => {
    const calls = [],
      failure = new Error('write failed'),
      slot = 0xffff,
      mem = {
        wram: new Uint8Array(0x20000),
        write16(at, value) {
          calls.push(['write', at, value]);
          if (calls.length === failAt) throw failure;
        },
        read16(at) {
          calls.push(['read', at]);
          return 0;
        },
      },
      services = { mem, dataBank: 0x80 },
      expected = [
        ...[
          W.OBJECT_BOX_X1,
          W.OBJECT_BOX_X2,
          W.OBJECT_BOX_Y1,
          W.OBJECT_BOX_Y2,
          W.OBJECT_BOX_HEIGHT,
          W.MOTION_ACTIVE,
        ].map((base) => ['write', W.WRAM + base + slot, 0]),
        ['write', 0x800000 + W.OBJECT_PICTURE_CHANGE + slot, 0],
        ['write', W.WRAM + W.OBJECT_PICTURE + slot, 0],
        ['write', 0x800000 + W.OBJECT_ACTION_DIRECTIONS + slot, 0],
        ['write', 0x800000 + W.OBJECT_SELECTION + slot, 0xffff],
        ['write', W.WRAM + W.OBJECT_ANIMATION_CLOCK + slot, LIFECYCLE_FLAGS.animationClockStart],
        ['write', W.WRAM + W.OBJECT_FRAME_REPEATS + slot, 1],
        ['read', 0x800000 + W.OBJECT_TILE_SLOT_COUNT + slot],
      ];
    if (failAt)
      assert.throws(
        () => releaseObjectGraphics(mem, services, slot),
        (error) => error === failure,
      );
    else releaseObjectGraphics(mem, services, slot);
    assert.deepEqual(calls, failAt ? expected.slice(0, failAt) : expected);
  });
