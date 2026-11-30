import test from 'node:test';
import assert from 'node:assert/strict';
import { objectEntry, findFreeObject } from '../src/state/object-entries.mjs';
import {
  objectTable,
  detachObjectStorage,
  setObjectWord,
  OBJECT_SLOTS,
} from '../src/state/objects.mjs';
import { createObjectAt } from '../src/game/object-create.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';
import * as W from '../src/data/wram.mjs';

const memory = () => new VmMemory(cartridge.rom, undefined, null, cartridge.present);

test('cached object records follow late detachment and retain word storage', () => {
  const mem = memory(),
    entry = objectEntry(mem.wram, 7);
  assert.equal(entry.slot, 14);
  assert.equal(objectEntry(mem.wram, 7), entry);
  entry.x = 0x1234;
  entry.task = 0x5678;
  const owner = detachObjectStorage(mem.wram);
  mem.wram.fill(0xee, W.OBJECT_X, W.OBJECT_X + OBJECT_SLOTS * 2);
  assert.equal(entry.x, 0x1234);
  entry.x = -2;
  assert.equal(owner.x[7], 0xfffe);
  setObjectWord(mem, 'task', entry.slot, 0x9876);
  assert.equal(entry.task, 0x9876);
  assert.equal(mem.wram[W.OBJECT_X + entry.slot], 0xee);
  assert.equal(objectEntry(memory().wram, 7).x, 0);
});

for (const index of [-1, 0.5, NaN, OBJECT_SLOTS])
  test(`object record rejects an invalid ordinary index (${index})`, () => {
    assert.throws(
      () => objectEntry(memory().wram, index),
      (error) => error.reason === 'object_index_required' && Object.is(error.index, index),
    );
  });

for (const detached of [false, true]) {
  test(`free-object search selects the last negative kind and preserves a full table (${detached})`, () => {
    const mem = memory(),
      owner = detached ? detachObjectStorage(mem.wram) : objectTable(mem.wram);
    assert.equal(findFreeObject(mem.wram), undefined);
    owner.kind[0] = 0xffff;
    owner.kind[OBJECT_SLOTS - 1] = 0x8000;
    const last = findFreeObject(mem.wram);
    assert.equal(last, objectEntry(mem.wram, OBJECT_SLOTS - 1));
    last.kind = 5;
    assert.equal(findFreeObject(mem.wram), objectEntry(mem.wram, 0));
    owner.kind[0] = 7;
    assert.equal(findFreeObject(mem.wram), undefined);
    assert.equal(last.kind, 5);
  });

  test(`initialization retains uninitialized fields across a kind-read detachment (${detached})`, () => {
    const mem = memory(),
      a = { mem, dataBank: 0x80 };
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    const entry = objectEntry(mem.wram, OBJECT_SLOTS - 1),
      state = objectCreationState(mem.wram);
    entry.kind = 0xffff;
    entry.task = 0x1234;
    entry.palette = 0xabcd;
    entry.animationSpeed = 0x4455;
    entry.frameCount = 6;
    entry.depthBias = 7;
    entry.motionMode = 8;
    state.drawIndex = 0xfffe;
    let reads = 0;
    mem.read8 = () => {
      assert.equal(state.result, entry.slot);
      assert.equal(entry.kind, 5);
      detachObjectStorage(mem.wram);
      return reads++ === 0 ? 0x34 : 0x12;
    };
    assert.equal(
      createObjectAt(mem, a, { kind: 5, x: 0x4001, y: 0xffff, height: 0x8001, script: 0xffff }),
      entry.slot,
    );
    assert.equal(reads, 2);
    assert.equal(entry.flags, 0x1234);
    assert.equal(entry.x, 4);
    assert.equal(entry.y, 0xfffc);
    assert.equal(entry.height, 4);
    assert.equal(entry.diagonal, 0);
    assert.equal(entry.selection, 0xffff);
    assert.equal(entry.task, 0x1234);
    assert.equal(entry.palette, 0xabcd);
    assert.equal(entry.animationSpeed, 0x4455);
    assert.equal(entry.frameCount, 6);
    assert.equal(entry.depthBias, 7);
    assert.equal(entry.motionMode, 8);
  });
}
