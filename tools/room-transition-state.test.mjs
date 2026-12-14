import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { screenShadow } from '../src/platform/screen-shadows.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { cameraMaps } from '../src/state/camera-maps.mjs';
import {
  requestScene,
  requestRoomChange,
  resetPlayerControl,
} from '../src/game/script-requests.mjs';
import { sceneRequestSequence } from '../src/game/scene-request.mjs';
import { enterRoomSequence, forceBlank } from '../src/game/room-entry.mjs';
import { raiseStoryStage, storyStage } from '../src/game/room-story.mjs';
import * as W from '../src/data/wram.mjs';

test(`room transitions share saved state and pointer/camera aliases`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachSceneRoom(mem.wram);
  detachCombat(mem.wram);
  detachCameraMaps(mem.wram);
  detachFrontend(mem.wram);
  detachMatrix(mem.wram);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  const state = roomTransitionState(mem.wram);
  requestScene(mem, 3, 4, 5);
  assert.deepEqual([state.request, state.argument, state.room], [3, 4, 5]);
  requestRoomChange(mem, 6);
  assert.equal(state.request, W.SCENE_REQUEST_ROOM_ONLY);
  assert.equal(state.argument, 4);
  assert.equal(state.room, 6);
  state.startDirection = 0x1234;
  assert.equal(state.camera.projectedY, 0x1234);
  state.camera.projectedY = 0xabcd;
  assert.equal(state.startDirection, 0xabcd);
  state.cameraBox = 0x4567;
  state.cameraBoxHigh = 0x89ab;
  assert.equal(state.cameraBox, 0xab67);
  assert.equal(state.cameraBoxBank, 0x89);
  mem.write16(W.WRAM + 0x88, 0x55cc);
  const entry = enterRoomSequence({ a: { mem } }, [], 0);
  entry.next().value();
  assert.equal(state.header.bank, 0x99);
  assert.equal(mem.read8(W.WRAM + 0x89), 0x55);
  assert.equal(state.fade, 0xfffe);
  assert.equal(state.fadeFrames, 10);
  forceBlank(mem.wram);
  assert.equal(state.fade, 0);
  assert.equal(screenShadow(mem.wram, 'brightness'), 0x80);
  mem.write16(W.WRAM + W.GAME_OPTIONS, W.OPTION_MUSIC_RESTORE);
  assert.equal(state.restoreMusic, true);
  state.request = 0xffff;
  const request = {};
  assert.equal(sceneRequestSequence({ a: { mem } }, [], request).next().done, true);
  assert.equal(request.taken, false);
  for (const stage of [1, 2, 1]) raiseStoryStage(mem, stage);
  assert.equal(storyStage(mem), 2);
  raiseStoryStage(mem, 16);
  raiseStoryStage(mem, 17);
  assert.equal(state.storyStage, 0x8000);
  assert.equal(storyStage(mem), 0);
  resetPlayerControl(mem);
  assert.equal(mem.read16(W.WRAM + W.PLAYER_IDLE), 0xffff);
  assert.equal(mem.read16(W.WRAM + W.AIMING_WEAPON), 0);
  assert.equal(mem.read16(W.WRAM + W.PLAYER_HIT_FRAMES), 0);
});

test('room cursor banks and camera copies follow late owners without refreshing raw bytes', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = roomTransitionState(mem.wram);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  detachCameraMaps(mem.wram);
  state.header.offset = 0x1234;
  state.header.bank = 0xab;
  assert.equal(state.header.address, 0xab1234);
  assert.equal(mem.wram[0x88], 0);
  state.cameraBox = 0x5678;
  state.cameraBoxBank = 0x9a;
  state.camera.copyBoxSource();
  assert.equal(state.camera.boxAddress, 0x9a5678);
  // The box copy is the camera's own service word, apart from the object work words.
  assert.equal(objectWork(mem.wram).streamOffset[0], 0);
  assert.equal(objectWork(mem.wram).streamBank[0], 0);
  assert.equal(mem.wram[0x3e], 0);
  // A failed second source byte keeps the completed low-byte publication. Named owner
  // fields resolve their array once, so the failing field is in place before any access.
  const failing = new VmMemory(cartridge.rom, undefined, null);
  cameraMaps(failing.wram).box = {
    0: 0xcd,
    get 1() {
      throw new Error('box byte failed');
    },
  };
  const late = roomTransitionState(failing.wram);
  assert.throws(() => late.camera.copyBoxSource(), /box byte failed/);
  assert.equal(late.camera.boxAddress, 0xcd);
});
