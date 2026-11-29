import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { updateCutsceneFrame } from '../src/cutscene/cutscene-scene.mjs';
import { BG_1, BG_2 } from '../src/constants/ppu.mjs';
for (const detached of [false, true])
  test(`cutscene frame retains live motion reads and captured fade values (${detached})`, () => {
    for (const [speed, target, step, expected] of [
      [1, 2, 5, 2],
      [2, 1, 5, 1],
      [2, 4, 0, 2],
      [40000, 50000, 30000, 4464],
    ]) {
      const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
        { mem } = side;
      if (detached) {
        detachObjectStorage(mem.wram);
        detachFrontend(mem.wram);
      }
      const state = cutsceneState(mem.wram),
        scrolls = [];
      state.position = 0x80;
      state.scene = 0x8000;
      state.scrollY = 0xabcd;
      state.brightness = 15;
      state.brightnessTarget = 14;
      side.a.video.setScrollBytes = (...args) => {
        scrolls.push(args);
        if (args[0] === BG_2) {
          state.speed = speed;
          state.speedTarget = target;
          state.speedStep = step;
          state.position = 0xfffe;
        }
      };
      side.a.video.setDisplay = (value) => {
        assert.equal(value, 15);
        state.brightness = 3;
      };
      updateCutsceneFrame({ a: side.a });
      assert.deepEqual(scrolls, [
        [BG_2, false, 0xfe, 1],
        [BG_1, true, 0xcd, 0xab],
      ]);
      assert.equal(state.speed, expected);
      assert.equal(state.position, (0xfffe + expected) & 0xffff);
      assert.equal(state.brightness, 14);
    }
  });
