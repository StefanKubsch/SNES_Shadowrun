import test from 'node:test';
import assert from 'node:assert/strict';
import { detachFrontend } from '../src/state/frontend.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { startBrightnessFade, stepBrightnessFade } from '../src/game/game-nmi.mjs';
import {
  clearScreenShadows,
  screenShadow,
  setScreenShadow,
} from '../src/platform/screen-shadows.mjs';

test('clearing layer shadows preserves the independently controlled display word', () => {
  const wram = new Uint8Array(0x20000);
  setScreenShadow(wram, 'brightness', 0xab87);
  for (const name of ['mainLayers', 'subLayers', 'windowLayers', 'programs'])
    setScreenShadow(wram, name, 0x1234);
  clearScreenShadows(wram);
  assert.equal(screenShadow(wram, 'brightness'), 0xab87);
  for (const name of ['mainLayers', 'subLayers', 'windowLayers', 'programs'])
    assert.equal(screenShadow(wram, name), 0);
});
test('game fade preserves display high bytes, terminal frames and word wrapping', () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  const state = gameFrameState(wram);
  for (const [amount, display, expected, stopped] of [
    [1, 0xab82, 0xab81, false],
    [1, 0xab80, 0xab80, true],
    [-1, 0xab80, 0xab01, false],
    [-1, 0xab8f, 0xab8f, true],
    [0x8000, 0xab02, 0xab01, false],
  ]) {
    setScreenShadow(wram, 'brightness', display);
    startBrightnessFade(wram, amount);
    assert.equal(state.fadeFrames, (Math.abs(amount) + 8) & 0xffff);
    state.fadeFrames = 1;
    stepBrightnessFade(wram);
    assert.equal(screenShadow(wram, 'brightness'), expected);
    assert.equal(state.fade, stopped ? 0 : -amount & 0xffff);
    assert.equal(state.fadeFrames, Math.abs(amount));
  }
  state.fade = 2;
  state.fadeFrames = 0;
  setScreenShadow(wram, 'brightness', 0xcd83);
  stepBrightnessFade(wram);
  assert.equal(state.fadeFrames, 0xffff);
  assert.equal(screenShadow(wram, 'brightness'), 0xcd83);
  state.fade = 0;
  stepBrightnessFade(wram);
  assert.equal(state.fadeFrames, 0xffff);
  startBrightnessFade(wram, 0x7fff);
  assert.equal(state.fade, 0x8001);
  assert.equal(state.fadeFrames, 0x8007);
});
