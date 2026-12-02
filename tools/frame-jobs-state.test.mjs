import test from 'node:test';
import assert from 'node:assert/strict';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import {
  uploadPortraitGraphics,
  uploadGlove,
  uploadVramRecords,
  uploadScenePalettes,
  clearTextTiles,
  updateGameFrame,
} from '../src/game/game-nmi.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    if (detached)
      for (const detach of [
        detachFrontend,
        detachCombat,
        detachSceneRoom,
        detachWindowsText,
        detachCameraMaps,
        detachObjectWork,
        detachScratchSlots,
        detachMatrix,
      ])
        detach(wram);
    return { wram, state: frameJobsState(wram), raw: workspaceMemory(wram) };
  };
  test(
    'portrait and glove output retain late reads and request acknowledgements (' + detached + ')',
    () => {
      const { wram, state, raw } = fixture();
      state.portraitRequest = 0x800;
      raw.write16Bank0(W.PORTRAIT_PALETTE_START, 0xab91);
      const video = {
        startVramTransfer(address) {
          assert.equal(address, 0x800);
          state.portraitPointer = 0xfffe;
          state.portraitBank = 0x8d;
          state.portraitColour = 0xa1;
          state.portraitRequest = 2;
        },
        sendPalette(source, colour) {
          assert.equal(source, 0x8d0001);
          assert.equal(colour, 0xa1);
        },
      };
      uploadPortraitGraphics(wram, { video });
      assert.equal(state.portraitRequest, 0xffff);
      assert.equal(raw.read16Bank0(W.PORTRAIT_PALETTE_START), 0xaba1);
      state.glovePicture = 1;
      video.sendSplitPicture = () => {
        state.gloveKind = 0;
        state.gloveX = 33;
        state.glovePicture = 2;
      };
      video.hideFirstSprite = (x, y) => {
        assert.deepEqual([x, y], [33, 0xf0]);
      };
      uploadGlove(wram, { video });
      assert.equal(state.glovePicture, 0);
    },
  );
  test('frame queue retains reverse order and partial writes on failure (' + detached + ')', () => {
    const { wram, state, raw } = fixture(),
      sent = [];
    state.jobs = 1;
    state.uploadIndex = 2;
    for (const offset of [0, 2]) {
      raw.write16Bank0(W.VRAM_UPLOAD_BANKS + offset, 0xab7e);
      raw.write16Bank0(W.VRAM_UPLOAD_SOURCES + offset, 0x1234 + offset);
      raw.write16Bank0(W.VRAM_UPLOAD_ADDRESSES + offset, 0x2000 + offset);
    }
    const video = {
      sendVramRecord(source, bytes, address) {
        sent.push([source, bytes, address]);
        if (sent.length === 1) raw.write16Bank0(W.VRAM_UPLOAD_SOURCES, 0x4567);
        else throw new Error('output failed');
      },
    };
    assert.throws(() => uploadVramRecords(wram, { video }), /output failed/);
    assert.deepEqual(
      sent.map(([source, , address]) => [source, address]),
      [
        [0x7e1236, 0x2002],
        [0x7e4567, 0x2000],
      ],
    );
    assert.equal(state.uploadIndex, 2);
    video.sendVramRecord = () => {};
    uploadVramRecords(wram, { video });
    assert.equal(state.uploadIndex, 0xfffe);
    state.uploadIndex = 0x2000 - W.VRAM_UPLOAD_SOURCES - 1;
    assert.throws(
      () => uploadVramRecords(wram, { video }),
      (error) => error.reason === 'nmi_list_required',
    );
    assert.equal(state.uploadIndex, 0x2000 - W.VRAM_UPLOAD_SOURCES - 1);
  });
  test(
    'scene palette count is captured and backdrop is read after output (' + detached + ')',
    () => {
      const { wram, state, raw } = fixture(),
        colours = [];
      state.sceneUpload = 1;
      uploadScenePalettes(wram, { video: {} });
      assert.equal(state.sceneUpload, 1);
      state.sceneCount = 2;
      raw.write16Bank0(W.SCENE_PALETTE_LIST + 4, 2);
      raw.write16Bank0(W.SCENE_PALETTE_LIST + 2, 1);
      uploadScenePalettes(wram, {
        video: {
          sendPalette(source, colour) {
            colours.push(colour);
            state.sceneCount = 0;
            state.backdrop = 0x1234;
          },
          setColour(index, colour) {
            assert.deepEqual([index, colour], [0, 0x1234]);
          },
        },
      });
      assert.deepEqual(colours, [33, 17]);
      assert.equal(state.sceneUpload, 0);
    },
  );
  test('text frame requests remain live between outputs (' + detached + ')', () => {
    const { wram, state } = fixture(),
      sent = [];
    state.tileUpload = 1;
    state.tileBytes = 1;
    state.tileAddress = 0xfffe;
    const video = {
      clearVramChunk(source, bytes, address) {
        sent.push(['clear', bytes, address]);
        assert.equal(state.tileUpload, 0);
        assert.equal(state.tileAddress, 0x9fe);
        state.mapUpload = 1;
      },
      copyWramToVram(source, bytes, address) {
        sent.push(['copy', bytes, address]);
        state.bufferUpload = 1;
        state.bufferBytes = 5;
        state.bufferAddress = 0x3456;
        if (bytes === 5) {
          state.bufferReadback = 1;
          state.bufferAddress = 0x4567;
        }
      },
      readVramToWram(address, bytes) {
        sent.push(['read', bytes, address]);
      },
    };
    clearTextTiles(wram, { video });
    assert.deepEqual(sent, [
      ['clear', 1, 0xfffe],
      ['copy', 0x740, 0x7800],
      ['copy', 5, 0x3456],
      ['read', 16, 0x4567],
    ]);
    assert.deepEqual([state.mapUpload, state.bufferUpload, state.bufferReadback], [0, 0, 0]);
  });
  test(
    'frame display reads remain live after each output and input latch (' + detached + ')',
    () => {
      const { wram, state } = fixture(),
        display = gameFrameState(wram),
        sent = [];
      state.portraitRequest = 0xffff;
      const video = {
        hideFirstSprite() {},
        setDisplay(value) {
          sent.push(value);
          display.mainLayers = 0xab03;
        },
        setMainLayers(value) {
          sent.push(value);
          display.subLayers = 0xcd04;
        },
        setSubLayers(value) {
          sent.push(value);
          display.windowLayers = 0xef05;
        },
        setMainWindowLayers(value) {
          sent.push(value);
          display.hdmaChannels = 0x1206;
        },
        enableHdma(value) {
          sent.push(value);
        },
      };
      video.video = video;
      display.brightness = 0xab07;
      updateGameFrame({
        a: { mem: { wram }, video, busRead: (address) => (address === 0x4218 ? 0x1234 : 0) },
      });
      assert.deepEqual(sent, [0x80, 7, 3, 4, 5, 6]);
      assert.equal(display.padHeld, 0x1234);
    },
  );
}
