import test from 'node:test';
import assert from 'node:assert/strict';
import { detachFrontend } from '../src/state/frontend.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { startBrightnessFade, stepBrightnessFade } from '../src/game/game-nmi.mjs';
for (const detached of [false, true]) {
  test(
    'game fade preserves display high bytes, terminal frames and word wrapping (' + detached + ')',
    () => {
      const wram = new Uint8Array(0x20000);
      if (detached) detachFrontend(wram);
      const state = gameFrameState(wram);
      for (const [amount, display, expected, stopped] of [
        [1, 0xab82, 0xab81, false],
        [1, 0xab80, 0xab80, true],
        [-1, 0xab80, 0xab01, false],
        [-1, 0xab8f, 0xab8f, true],
        [0x8000, 0xab02, 0xab01, false],
      ]) {
        state.brightness = display;
        startBrightnessFade(wram, amount);
        assert.equal(state.fadeFrames, (Math.abs(amount) + 8) & 0xffff);
        state.fadeFrames = 1;
        stepBrightnessFade(wram);
        assert.equal(state.brightness, expected);
        assert.equal(state.fade, stopped ? 0 : -amount & 0xffff);
        assert.equal(state.fadeFrames, Math.abs(amount));
      }
      state.fade = 2;
      state.fadeFrames = 0;
      state.brightness = 0xcd83;
      stepBrightnessFade(wram);
      assert.equal(state.fadeFrames, 0xffff);
      assert.equal(state.brightness, 0xcd83);
      state.fade = 0;
      stepBrightnessFade(wram);
      assert.equal(state.fadeFrames, 0xffff);
      startBrightnessFade(wram, 0x7fff);
      assert.equal(state.fade, 0x8001);
      assert.equal(state.fadeFrames, 0x8007);
    },
  );
}
