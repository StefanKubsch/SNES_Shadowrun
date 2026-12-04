import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, setObjectWord, readStateByte } from '../src/state/objects.mjs';
import { detachSprites } from '../src/state/sprites.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { matrixState } from '../src/state/matrix.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { objectSpriteState } from '../src/state/object-sprites.mjs';
import { enterObjectSpritesInPlace } from '../src/game/object-sprites.mjs';
import * as W from '../src/data/wram.mjs';
for (const depthOrder of [0, 1])
  test(`object sprite keeps projection, priority and byte aliases (${depthOrder})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    detachObjectStorage(mem.wram);
    detachSprites(mem.wram);
    detachSceneRoom(mem.wram);
    detachObjectWork(mem.wram);
    detachScratchSlots(mem.wram);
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
test(`object sprite occlusion buffers stop outside the scene owner's fields`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachSceneRoom(mem.wram);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  const state = objectSpriteState(mem),
    last = W.OCCLUSION_TILES - W.OCCLUSION_MASKS - 2;
  state.masks.write(last, 0xabcd);
  assert.equal(state.masks.read(last), 0xabcd);
  assert.equal(mem.read16(W.WRAM + W.OCCLUSION_MASKS + last), 0xabcd);
  for (const offset of [last + 1, last + 2, -2])
    assert.throws(() => state.masks.write(offset, 0x1234), {
      reason: 'state_index_open',
      name: 'occlusionMasks',
      index: offset,
    });
  assert.equal(state.masks.read(last), 0xabcd);
  // A part's priority is the mask three parts before it (parts start at 3).
  assert.equal(state.partPriority(last + 6), 0xabcd);
  state.depth = 0xabcd;
  state.priorityByte = 0x20;
  assert.equal(state.depth, 0xab20);
});

// The sprite pass's words are its own service words (step 259): their aliases stay
// inside the pass, apart from the object work words at the same addresses. The depth
// word at 35 stays shared: its bytes are the Matrix text pointer's (high byte at 35,
// bank at 36), which other services use as scratch outside the Matrix.
test('sprite work keeps its byte aliases in its own words and shares the depth word', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    state = objectSpriteState(mem);
  state.pictureBank = 0x1234;
  const work = objectWork(mem.wram);
  state.screenX = 0xabcd;
  assert.equal(work.pointerOffset[0], 0);
  assert.equal(state.pictureBank, 0xcd34);
  state.screenXHigh = 0x56;
  assert.equal(state.screenX, 0x56cd);
  const matrix = matrixState(mem.wram);
  state.depth = 0x9876;
  assert.deepEqual([matrix.textPointer[0] >> 8, matrix.textPointerBank[0]], [0x76, 0x98]);
  state.priorityByte = 0x20;
  assert.deepEqual([matrix.textPointer[0] >> 8, matrix.textPointerBank[0]], [0x20, 0x98]);
  state.oamOffset = 0x4321;
  assert.equal(mem.read16(W.WRAM + 132), 0);
  assert.equal(readStateByte(mem.wram, 17), 0);
  assert.equal(mem.wram[17], 0);
  assert.equal(mem.wram[53], 0);
});

// Recording 2026-12-03 (new game, German): an object above the map made the occlusion
// pass read the wall map at offset FFF6, which stopped the task. The original reads
// the word at 7F:FFF6 there, and inside the table its own word.
test('wall map words outside the table read the bank 7F word the original reads', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachSceneRoom(mem.wram);
  const state = objectSpriteState(mem),
    lastWord = 0xfff6;
  mem.write16(W.WALL_MAP + lastWord, 0x8123);
  mem.write16(W.WALL_MAP + 2, 0x4567);
  assert.equal(state.wallMap(lastWord), 0x8123);
  assert.equal(state.wallMap(2), 0x4567);
  assert.throws(() => state.wallMap(0xffff), { reason: 'state_index_open' });
});
