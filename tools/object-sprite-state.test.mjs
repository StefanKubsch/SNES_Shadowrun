import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, setObjectWord, readStateByte } from '../src/state/objects.mjs';
import { detachSprites } from '../src/state/sprites.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { objectSpriteState } from '../src/state/object-sprites.mjs';
import { enterObjectSpritesInPlace } from '../src/game/object-sprites.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  for (const depthOrder of [0, 1])
    test(`object sprite keeps projection, priority and byte aliases (${detached}, ${depthOrder})`, () => {
      const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
      if (detached) {
        detachObjectStorage(mem.wram);
        detachSprites(mem.wram);
        detachSceneRoom(mem.wram);
        detachObjectWork(mem.wram);
        detachScratchSlots(mem.wram);
      }
      const original = mem.read8.bind(mem);
      const picture = [0, 0, 0x11, 0];
      mem.read8 = (at) => (at >= 0x9b8000 && at < 0x9b8004 ? picture[at - 0x9b8000] : original(at));
      const state = objectSpriteState(mem);
      state.camera.x = 0x600;
      state.camera.y = 0xc00;
      state.oamOffset = 4;
      setObjectWord(mem, 'depthOrder', 0, depthOrder);
      setObjectWord(mem, 'vramSlotHead', 0, 7);
      mem.write8(W.WRAM + W.VRAM_SLOT_NEXT + 7, 9);
      enterObjectSpritesInPlace({ a: { mem } }, 0, 0);
      assert.equal(state.oamOffset, 8);
      assert.equal(mem.read8(W.WRAM + W.OAM_BUFFER + 4), 0);
      assert.equal(mem.read8(W.WRAM + W.OAM_BUFFER + 5), 255);
      assert.equal(mem.read8(W.WRAM + W.OAM_BUFFER + 6), 7);
      assert.equal(mem.read8(W.WRAM + W.OAM_BUFFER + 7), depthOrder ? 0x20 : 0x30);
      assert.equal(state.tileByte, 9);
      state.pictureBank = 0x9c;
      assert.equal(state.screenX & 255, 0);
      state.screenX = 0x1234;
      assert.equal(state.pictureBank, 0x349c);
      assert.equal(state.pictureBankByte, 0x9c);
    });
  test(`object sprite preserves occlusion access guard ordering (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(mem.wram);
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
    }
    const state = objectSpriteState(mem),
      last = 0x2000 - W.OCCLUSION_MASKS - 2;
    state.masks.write(last, 0xabcd);
    assert.equal(state.masks.read(last), 0xabcd);
    assert.throws(() => state.masks.write(last + 1, 0x1234), {
      reason: 'object_slot_required',
      field: W.OCCLUSION_MASKS,
      index: last + 1,
    });
    assert.equal(state.masks.read(last), 0xabcd);
    state.depth = 0xabcd;
    state.priorityByte = 0x20;
    assert.equal(state.depth, 0xab20);
  });
}

test('sprite work shares cross-owner words and byte aliases through resident owners', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    state = objectSpriteState(mem);
  state.pictureBank = 0x1234;
  const work = objectWork(mem.wram);
  state.screenX = 0xabcd;
  assert.equal(work.pointerOffset[0], 0xabcd);
  assert.equal(state.pictureBank, 0xcd34);
  state.screenXHigh = 0x56;
  assert.equal(work.pointerOffset[0], 0x56cd);
  state.depth = 0x9876;
  assert.equal(work.pictureOffset[0], 0x9876);
  state.priorityByte = 0x20;
  assert.equal(work.pictureOffset[0], 0x9820);
  state.oamOffset = 0x4321;
  assert.equal(mem.read16(W.WRAM + 132), 0x4321);
  assert.equal(readStateByte(mem.wram, 17), 0xcd);
  assert.equal(mem.wram[17], 0);
  assert.equal(mem.wram[53], 0);
});
