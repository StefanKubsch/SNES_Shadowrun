import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { spritePassState } from '../src/state/sprite-pass.mjs';
import { detachSpriteBuffer } from '../src/platform/sprite-buffer.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { buildSpritesInPlace } from '../src/game/sprite-list.mjs';
import * as W from '../src/data/wram.mjs';
import { SPRITE_HIDDEN_TOP } from '../src/state/sprites.mjs';

test(`sprite pass preserves sorting, the reserved sprite and the hide guard`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  const sprites = detachSpriteBuffer(mem.wram);
  detachSceneRoom(mem.wram);
  detachObjectStorage(mem.wram);
  const state = spritePassState(mem.wram);
  state.lastIndex = 2;
  state.writeObject(0, 0);
  state.writeObject(2, 2);
  state.sort.secondKey = 0x1234;
  state.player = 0xffff;
  state.jobs = 0xffff;
  sprites.y[0] = 9;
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
  assert.equal(sprites.y[0], 9);
  assert.equal(sprites.y[1], SPRITE_HIDDEN_TOP);
  assert.equal(mem.read8(W.WRAM + W.SPRITE_BUFFER + 5), 0xf0, 'hidden in the OAM form');
  assert.equal(sprites.large[127], 1);
  assert.equal(state.jobs, 0);
  assert.equal(state.spriteIndex, 1);
  assert.equal(mem.read8(W.WRAM + W.SPRITE_SIZE_TABLE), 0xaa);
  state.spriteIndex = 129;
  sprites.y[1] = 17;
  assert.throws(() => state.hideRemaining(), {
    taskBoundary: true,
    reason: 'task_sprite_clear_target_open',
    index: 129,
  });
  assert.equal(sprites.y[1], 17);
  assert.throws(() => state.readObject(0xffff), {
    taskBoundary: true,
    reason: 'object_slot_required',
    base: W.DRAW_LIST,
    index: 0xffff,
  });
});
