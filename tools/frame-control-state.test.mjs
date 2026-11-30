import test from 'node:test';
import assert from 'node:assert/strict';
import { frameControlState, SCENE_SPRITE_BUFFER } from '../src/state/frame-control.mjs';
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
for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    wram.fill(0x5a);
    if (detached)
      for (const detach of [detachFrontend, detachCameraMaps, detachObjectStorage]) detach(wram);
    return { wram, raw: workspaceMemory(wram), state: frameControlState(wram) };
  };
  test(
    'frame control preserves byte neighbours and publishes state before output (' + detached + ')',
    () => {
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
    },
  );
  test(
    'scene screen keeps sprite fields and reads clear colour after output (' + detached + ')',
    () => {
      const { wram, raw, state } = fixture(),
        calls = [];
      state.clearColour = 7;
      const video = {
        setDisplay() {},
        resetRegisters() {
          assert.equal(state.callback, 0x81ec15);
        },
        clearVram() {},
        copyToOam(source, bytes) {
          assert.deepEqual([source, bytes], [SCENE_SPRITE_BUFFER, 544]);
          for (let at = 0; at < 512; at += 4) {
            assert.equal(raw.read16Bank0(W.OAM_SHADOW + at), 0xf0ff);
            assert.equal(raw.read16Bank0(W.OAM_SHADOW + at + 2), 0x5a5a);
          }
          for (let at = 512; at < 544; at += 2) assert.equal(raw.read16Bank0(W.OAM_SHADOW + at), 0);
          assert.equal(raw.read16Bank0(W.OAM_SHADOW - 2), 0x5a5a);
          assert.equal(raw.read16Bank0(W.OAM_SHADOW + 544), 0x5a5a);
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
    },
  );
  test(
    'frame dispatch captures callback before counter update and retains long bus accesses (' +
      detached +
      ')',
    () => {
      const { wram, raw, state } = fixture(),
        reads = [];
      state.callback = 0x81e839;
      state.counter = 0xffff;
      const mem = {
        wram,
        read16(address) {
          reads.push(['word', address]);
          if (address === W.WRAM + W.RANDOM_STATE) state.callback = 0;
          return raw.read16(address);
        },
        read8(address) {
          reads.push(['byte', address]);
          return raw.read8(address);
        },
        write16(address, value) {
          reads.push(['store', address, value]);
          raw.write16(address, value);
        },
      };
      runFrameJobs({ mem }, 1);
      assert.equal(state.counter, 0);
      assert.deepEqual(reads, [
        ['word', W.WRAM + W.NMI_CALLBACK],
        ['byte', W.WRAM + W.NMI_CALLBACK_BANK],
        ['word', W.WRAM + W.RANDOM_STATE],
        ['store', W.WRAM + W.RANDOM_STATE, 0],
      ]);
      assert.throws(
        () => runFrameJobs({ mem }, 0),
        (error) => error.reason === 'live_frame_callback_frontier' && error.target === 0,
      );
      assert.equal(state.counter, 0);
    },
  );
}
