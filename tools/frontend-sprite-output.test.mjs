import test from 'node:test';
import assert from 'node:assert/strict';
import { frontendSprites } from '../src/state/sprites.mjs';
import { sendIntroSprites } from '../src/platform/intro-sprites.mjs';
import { showCutsceneFrame } from '../src/platform/cutscene-layers.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { sendTitleSprites } from '../src/platform/title-video.mjs';
import { sendStartMenuFrame } from '../src/platform/start-menu-video.mjs';
import { sendMatrixSprites } from '../src/platform/matrix-video.mjs';
import { resetSceneVideo } from '../src/platform/scene-screen-video.mjs';

test('all scene and frontend sprite outputs share one live list and transfer source', () => {
  const wram = new Uint8Array(0x20000),
    list = frontendSprites(wram),
    calls = [];
  const video = {
    resetRegisters() {},
    clearVram() {},
    setColours() {},
    setScrollBytes() {},
    transfer() {},
    copySpritesToOam(source, shown) {
      assert.equal(source, 0x7e0f1e);
      assert.equal(shown, list);
      calls.push(shown.picture[0]);
      shown.picture[0]++;
    },
  };
  list.picture[0] = 0x123;
  for (const send of [
    sendIntroSprites,
    (video, wram) => showCutsceneFrame(video, wram, cutsceneState(wram)),
    sendTitleSprites,
    (video, wram) => sendStartMenuFrame({ wram }, video, { frameCounter: 0 }),
    sendMatrixSprites,
    resetSceneVideo,
  ])
    send(video, wram);
  assert.deepEqual(calls, [0x123, 0x124, 0x125, 0x126, 0x127, 0x128]);
  assert.equal(list.picture[0], 0x129);
});
