import { windowScreenState } from '../src/platform/window-screen-state.mjs';
import { noticeState } from '../src/state/notices.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { screenShadow, setScreenShadow } from '../src/platform/screen-shadows.mjs';
import { cameraMaps } from '../src/state/camera-maps.mjs';
import { frameRequests } from '../src/platform/frame-requests.mjs';
import { animationState } from '../src/state/animation.mjs';
import { gloveState } from '../src/state/glove.mjs';
import { cameraState } from '../src/state/camera.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { sceneRuntime } from '../src/system/scene-runtime.mjs';
import { setUpGameScreen, resetObjectSlots } from '../src/game/game-screen.mjs';
import { setUpGameWindows } from '../src/platform/window-screen.mjs';
const fixture = () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  for (const detach of [
    detachObjectStorage,
    detachFrontend,
    detachCombat,
    detachSceneRoom,
    detachCameraMaps,
    detachWindowsText,
  ])
    detach(side.mem.wram);
  return side;
};
test('object slot reset preserves transfer-before-free-list order', () => {
  const { mem } = fixture(),
    wram = mem.wram,
    state = animationState(wram);
  state.jobs = 7;
  state.drawIndex = 8;
  state.uploadIndex = 10;
  state.freeCount = 11;
  objectTable(wram).kind.fill(3);
  paletteState(wram).uploadBytes = 4;
  let transferred = false;
  const video = {
    setUpDma() {},
    transfer() {
      transferred = true;
      assert.equal(state.jobs, 0);
      assert.equal(paletteState(wram).uploadBytes, 0);
      assert.ok(objectTable(wram).kind.every((kind) => kind === 0xffff));
      assert.deepEqual([state.drawIndex, state.uploadIndex, state.freeCount], [8, 10, 11]);
    },
  };
  resetObjectSlots(wram, { video });
  assert.equal(transferred, true);
  assert.deepEqual(
    [state.drawIndex, state.uploadIndex, state.freeCount, state.freeHead],
    [0xfffe, 0xfffe, 64, 2],
  );
  for (let offset = 0; offset <= 0xee; offset += 2) {
    const next = offset + 2;
    assert.equal(state.readNext(offset), next + (next & 0x10));
  }
});

test('a failed sprite transfer leaves tile allocation and draw lists unchanged', () => {
  const { mem } = fixture(),
    state = animationState(mem.wram),
    failure = new Error('transfer failed');
  state.jobs = 7;
  state.drawIndex = 8;
  state.uploadIndex = 10;
  state.freeCount = 11;
  state.freeHead = 12;
  state.writeNext(0xee, 14);
  assert.throws(
    () =>
      resetObjectSlots(mem.wram, {
        video: {
          setUpDma() {},
          transfer() {
            throw failure;
          },
        },
      }),
    (error) => error === failure,
  );
  assert.deepEqual(
    [
      state.jobs,
      state.drawIndex,
      state.uploadIndex,
      state.freeCount,
      state.freeHead,
      state.readNext(0xee),
    ],
    [0, 8, 10, 11, 12, 14],
  );
});

for (const fail of [false, true]) {
  test(`window setup ${fail ? 'retains its prefix on a status failure' : 'finishes after drawing status'}`, () => {
    const side = fixture(),
      runtime = sceneRuntime(side.h),
      windows = windowScreenState(side.mem.wram),
      notices = noticeState(side.mem.wram),
      requests = frameRequests(side.mem.wram),
      failure = new Error('status failed');
    windows.slots.forEach((slot) => {
      slot.active = 7;
    });
    windows.manager.nextTile = 9;
    windows.manager.firstIndex = 8;
    windows.manager.lastIndex = 6;
    notices.effectFrames = 5;
    requests.tileUpload[0] = 4;
    requests.bufferUpload[0] = 3;
    requests.bufferReadback[0] = 2;
    let drawn = false;
    const draw = (received) => {
      drawn = true;
      assert.equal(received, runtime);
      assert.ok(windows.slots.every((slot) => slot.active === 0));
      assert.ok(notices.slots.every((slot) => slot.window === 0xffff));
      assert.equal(windows.manager.loadedStyle, 0);
      assert.deepEqual(
        [
          windows.manager.nextTile,
          windows.manager.firstIndex,
          windows.manager.lastIndex,
          notices.effectFrames,
          requests.tileUpload[0],
          requests.bufferUpload[0],
          requests.bufferReadback[0],
        ],
        [9, 8, 6, 5, 4, 3, 2],
      );
      if (fail) throw failure;
      windows.manager.nextTile = 11;
      requests.bufferUpload[0] = 12;
    };
    if (fail)
      assert.throws(
        () => setUpGameWindows(runtime, draw),
        (error) => error === failure,
      );
    else setUpGameWindows(runtime, draw);
    assert.equal(drawn, true);
    assert.deepEqual(
      [
        windows.manager.nextTile,
        windows.manager.firstIndex,
        windows.manager.lastIndex,
        notices.effectFrames,
        requests.tileUpload[0],
        requests.bufferUpload[0],
        requests.bufferReadback[0],
      ],
      fail ? [9, 8, 6, 5, 4, 3, 2] : [0x27, 0, 0xfffe, 0, 0, 0, 0],
    );
    if (!fail) assert.equal(requests.mapUpload[0], 0);
  });
}
test('game screen setup preserves task, scene, sound and layer reset order', () => {
  const side = fixture(),
    { mem } = side,
    wram = mem.wram,
    runtime = sceneRuntime(side.h),
    display = gameFrameState(wram),
    { uploadHeld } = cameraMaps(wram),
    glove = gloveState(mem.wram),
    camera = cameraState(wram),
    sound = cutsceneState(wram),
    room = roomTransitionState(wram);
  setScreenShadow(wram, 'brightness', 0xab0f);
  display.fade = 2;
  display.fadeFrames = 0x1234;
  display.padHeld = 0x4321;
  setScreenShadow(wram, 'mainLayers', 0xffff);
  glove.speedX = 3;
  glove.speedY = 4;
  glove.kind = 2;
  glove.targetTag = 3;
  glove.memberMenuActive = 7;
  camera.player = 2;
  camera.x = 10;
  camera.y = 20;
  camera.speedX = 1;
  camera.speedY = 2;
  uploadHeld[0] = 1;
  frameRequests(wram).portraitRequest[0] = 0x800;
  room.request = 3;
  sound.music = 5;
  sound.loadedSoundSet = 6;
  sound.soundVoices = 7;
  const windows = windowScreenState(wram),
    notices = noticeState(mem.wram);
  windows.slots.forEach((slot) => {
    slot.active = 7;
  });
  notices.effectFrames = 9;
  let disabled = false,
    layerWrites = 0,
    reset = false,
    enabled = false;
  const setCharacterBases = runtime.video.setCharacterBases.bind(runtime.video);
  runtime.video.setCharacterBases = (layer, value) => {
    assert.equal(disabled, true);
    assert.deepEqual(
      [screenShadow(wram, 'brightness'), display.fade, screenShadow(wram, 'mainLayers')],
      [0xab0f, 2, 0xffff],
    );
    layerWrites++;
    setCharacterBases(layer, value);
  };
  const originalWrite = runtime.port.write;
  runtime.port.write = (address, value, width, site) => {
    if (site === 0x809630) disabled = true;
    if (site === 0x809671) {
      enabled = true;
      assert.equal(reset, true);
      assert.equal(room.request, 0xffff);
      assert.equal(glove.memberMenuActive, 0);
      assert.deepEqual([sound.music, sound.loadedSoundSet, sound.soundVoices], [0xffff, 0, 0]);
      // The final game layers are added after enabling the callback. Keep their high byte.
      setScreenShadow(wram, 'mainLayers', 0xab04);
    }
    originalWrite(address, value, width, site);
  };
  setUpGameScreen(runtime, {
    reset() {
      reset = true;
      assert.ok(windows.slots.every((slot) => slot.active === 0));
      assert.deepEqual(
        [
          windows.manager.firstIndex,
          windows.manager.lastIndex,
          windows.manager.nextTile,
          windows.manager.loadedStyle,
          notices.effectFrames,
        ],
        [0, 0xfffe, 0x27, 0, 0],
      );
      assert.equal(room.request, 3);
      assert.equal(glove.memberMenuActive, 7);
      assert.deepEqual([sound.music, sound.loadedSoundSet, sound.soundVoices], [5, 6, 7]);
      assert.deepEqual(
        [
          glove.x,
          glove.y,
          glove.speedX,
          glove.speedY,
          glove.kind,
          glove.limitKind,
          glove.targetTag,
        ],
        [0x8000, 0x8000, 0, 0, 0, 0, 0xffff],
      );
      assert.deepEqual(
        [camera.player, camera.x, camera.y, camera.speedX, camera.speedY],
        [0xffff, 0, 0, 0, 0],
      );
      assert.equal(uploadHeld[0], 0);
      assert.equal(frameRequests(wram).portraitRequest[0], 0xffff);
    },
  });
  assert.equal(enabled, true);
  assert.equal(layerWrites, 2);
  assert.deepEqual(
    [
      screenShadow(wram, 'brightness'),
      display.fade,
      display.fadeFrames,
      display.padHeld,
      screenShadow(wram, 'mainLayers'),
    ],
    [0x80, 0, 0x1234, 0x4321, 0xab17],
  );
});
