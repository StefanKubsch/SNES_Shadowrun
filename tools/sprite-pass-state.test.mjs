import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { spritePassState } from '../src/state/sprite-pass.mjs';
import { detachSprites } from '../src/state/sprites.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { buildSpritesInPlace } from '../src/game/sprite-list.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`sprite pass preserves sorting, reserved entry and hide guard metadata (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSprites(mem.wram);
      detachSceneRoom(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = spritePassState(mem.wram);
    state.lastIndex = 2;
    state.writeObject(0, 0);
    state.writeObject(2, 2);
    state.sort.secondKey = 0x1234;
    state.player = 0xffff;
    state.jobs = 0xffff;
    state.writeY(0, 9);
    for (const [slot, depth] of [
      [0, 100],
      [2, 200],
    ]) {
      setObjectWord(mem, 'diagonal', slot, depth);
      setObjectWord(mem, 'flags', slot, W.OBJECT_NOT_DRAWN);
    }
    buildSpritesInPlace({ a: { mem } });
    assert.deepEqual([state.readObject(0), state.readObject(2)], [2, 0]);
    assert.equal(state.sort.secondKey, 0x1234);
    assert.equal(state.readY(0), 9);
    assert.equal(state.readY(1), 0xf0);
    assert.equal(state.jobs, 0);
    assert.equal(state.hideJump, 0xb936);
    assert.equal(mem.read8(W.WRAM + W.OAM_HIGH_TABLE), 0xaa);
    state.offset = 2;
    state.writeY(1, 17);
    assert.throws(() => state.hideRemaining(), {
      taskBoundary: true,
      reason: 'task_sprite_clear_target_open',
      target: 0xb935,
    });
    assert.equal(state.hideJump, 0xb935);
    assert.equal(state.readY(1), 17);
    assert.throws(() => state.readObject(0xffff), {
      taskBoundary: true,
      reason: 'object_slot_required',
      base: W.DRAW_LIST,
      index: 0xffff,
    });
  });
