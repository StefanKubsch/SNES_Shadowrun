import test from 'node:test';
import { frameCallback } from '../src/content/frame-callbacks.mjs';
import assert from 'node:assert/strict';
import { frameControlState } from '../src/state/frame-control.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import {
  setNmiCallback,
  enableNmiAndJoypad,
  disableNmi,
  startSceneScreen,
} from '../src/system/nmi.mjs';
import { runFrameJobs } from '../src/system/live-frame-jobs.mjs';
import * as W from '../src/data/wram.mjs';
import { frontendSprites } from '../src/state/sprites.mjs';
import { frontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
const fixture = () => {
  const wram = new Uint8Array(0x20000);
  wram.fill(0x5a);
  for (const detach of [detachFrontend, detachCameraMaps, detachObjectStorage]) detach(wram);
  return { wram, raw: workspaceMemory(wram), state: frameControlState(wram) };
};
test('frame control preserves byte neighbours and publishes state before output', () => {
  const { wram, raw, state } = fixture(),
    writes = [];
  raw.write16Bank0(W.NMITIMEN_SHADOW, 0xab04);
  raw.write16Bank0(W.NMI_CALLBACK_BANK, 0xcd00);
  setNmiCallback(wram, 0x12345678);
  assert.equal(state.callback, 0x345678);
  assert.equal(raw.read16Bank0(W.NMI_CALLBACK_BANK), 0xcd34);
  const port = {
    write(address, value, width, site) {
      assert.equal(state.interruptMask, value);
      writes.push([value, width, site]);
      state.interruptMask = 0x42;
    },
  };
  enableNmiAndJoypad(wram, port);
  assert.equal(state.interruptMask, 0x42);
  state.interruptMask = 0xc3;
  disableNmi(wram, port);
  assert.deepEqual(writes, [
    [0x85, 1, 0x81eb84],
    [0x43, 1, 0x81eb92],
  ]);
  assert.equal(raw.read16Bank0(W.NMITIMEN_SHADOW), 0xab42);
});
test('scene screen keeps sprite fields and reads clear colour after output', () => {
  const { wram, raw, state } = fixture(),
    calls = [],
    sprites = frontendSprites(wram);
  sprites.x.fill(0x1af);
  sprites.large.fill(1);
  sprites.picture[0] = 0x123;
  sprites.priority[0] = 2;
  state.clearColour = 7;
  const video = {
    setDisplay() {},
    resetRegisters() {
      assert.equal(state.callback, 0x81ec15);
      assert.equal(frontendSpriteWord(wram, 'entries', 0), 0xf0ff);
    },
    clearVram() {},
    memory: { wram },
    copySpritesToOam(source, list) {
      assert.equal(source, 0x7e0f1e);
      assert.equal(list, frontendSprites(wram));
      for (let at = 0; at < 512; at += 4) {
        assert.equal(frontendSpriteWord(wram, 'entries', at), 0xf0ff);
        assert.equal(frontendSpriteWord(wram, 'entries', at + 2), at === 0 ? 0x2123 : 0);
      }
      for (let at = 0; at < 32; at += 2) assert.equal(frontendSpriteWord(wram, 'sizes', at), 0);
      // The object table's storage under the old buffer keeps its bytes.
      for (const at of [-2, 0, 2, 544]) assert.equal(raw.read16Bank0(0x0f1e + at), 0x5a5a);
      state.clearColour = 0x1234;
    },
    setColours(first, ...colours) {
      assert.equal(first, 16);
      assert.equal(colours.length, 256);
      assert.ok(colours.every((colour) => colour === 0x1234));
      state.clearColour = 0xffff;
      state.clearedSceneWord = 0xffff;
    },
  };
  startSceneScreen(wram, video, {
    write(address, value) {
      calls.push(value);
    },
  });
  assert.deepEqual(calls, [1, 1]);
  assert.deepEqual([state.clearColour, state.clearedSceneWord], [0, 0]);
});
// The callback is the frame control owner's field (step 280).
test('frame dispatch reads the callback owner and steps the counter in its owner', () => {
  const { wram, raw, state } = fixture();
  // The published callback names the empty boot job (step 480).
  state.callback = frameCallback(0x81e839);
  state.counter = 0xffff;
  assert.equal(raw.read16(W.WRAM + W.NMI_CALLBACK), frameCallback(0x81e839) & 0xffff);
  const mem = { wram };
  runFrameJobs({ mem }, 1);
  assert.equal(state.counter, 0);
  state.callback = 0;
  assert.throws(
    () => runFrameJobs({ mem }, 0),
    (error) => error.reason === 'live_frame_callback_frontier' && error.target === 0,
  );
  assert.equal(state.counter, 0, 'an unknown callback stops before the counter steps');
});
