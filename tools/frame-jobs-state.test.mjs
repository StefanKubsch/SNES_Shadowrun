import test from 'node:test';
import assert from 'node:assert/strict';
import { gloveState } from '../src/state/glove.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { screenShadow, setScreenShadow } from '../src/platform/screen-shadows.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { writeStateByte } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom, sceneRoomState } from '../src/state/scene-room.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { servicePointers } from '../src/state/service-pointers.mjs';
import { frameRequests } from '../src/platform/frame-requests.mjs';
import { paletteBuffers } from '../src/platform/palette-buffers.mjs';
import {
  uploadPortraitGraphics,
  uploadGlove,
  uploadPictureRecords,
  uploadSprites,
  uploadScenePalettes,
  uploadObjectPalettes,
  uploadPaletteCycleStep,
  clearTextTiles,
} from '../src/platform/frame-uploads.mjs';
import { updateGameFrame } from '../src/game/game-nmi.mjs';
import * as W from '../src/data/wram.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';
const fixture = () => {
  const wram = new Uint8Array(0x20000);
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
  return { wram, raw: workspaceMemory(wram) };
};
test('portrait output reads palette operands late and acknowledges after palette output', () => {
  const { wram, raw } = fixture();
  const { portraitRequest, portraitPaletteStart } = frameRequests(wram);
  const { portraitOffset, portraitBank } = servicePointers(wram);
  portraitRequest[0] = 0x800;
  raw.write16Bank0(W.PORTRAIT_PALETTE_START, 0xab91);
  const video = {
    startVramTransfer(address) {
      assert.equal(address, 0x800);
      portraitOffset[0] = 0xfffe;
      portraitBank[0] = 0x8d;
      writeStateByte(wram, W.PORTRAIT_PALETTE_START, 0xa1);
      portraitRequest[0] = 2;
    },
    sendPalette(source, colour) {
      assert.equal(source, 0x8d0001);
      assert.equal(colour, 0xa1);
      throw Error('portrait palette output failed');
    },
  };
  assert.throws(
    () => uploadPortraitGraphics({ wram }, { video }),
    /portrait palette output failed/,
  );
  assert.deepEqual([portraitRequest[0], portraitPaletteStart[0]], [2, 0xaba1]);
  video.startVramTransfer = (address) => assert.equal(address, 2);
  video.sendPalette = (source, colour) => assert.deepEqual([source, colour], [0x8d0001, 0xa1]);
  uploadPortraitGraphics({ wram }, { video });
  assert.equal(portraitRequest[0], 0xffff);
  assert.equal(raw.read16Bank0(W.PORTRAIT_PALETTE_START), 0xaba1);
});
test('glove picture acknowledges before sampling the live sprite position', () => {
  const { wram } = fixture(),
    glove = gloveState(wram),
    sprites = [];
  glove.limitKind = 0xfffe;
  glove.kind = 0xffff;
  const video = {
    sendSplitPicture() {
      throw Error('glove output failed');
    },
    hideFirstSprite: (...args) => sprites.push(args),
    setFirstSprite: (...args) => sprites.push(args),
  };
  assert.throws(() => uploadGlove(wram, { video }), /glove output failed/);
  assert.equal(glove.limitKind, 0xfffe);
  assert.deepEqual(sprites, []);
  video.sendSplitPicture = (...args) => {
    assert.deepEqual(args, [0x8dfb78, 0x40, 0x100]);
    glove.kind = 0;
    glove.x = 0x21ff;
    glove.limitKind = 0xfffd;
  };
  uploadGlove(wram, { video });
  assert.equal(glove.limitKind, 0);
  glove.kind = 0xffff;
  glove.y = 0x4321;
  uploadGlove(wram, { video });
  assert.deepEqual(sprites, [
    [0x21, 0xf0],
    [0x21, 0x43, 0, 0x30],
  ]);
});
test('the portrait pointer selects loaded colours by index from 1', () => {
  const { wram } = fixture(),
    { portraitRequest } = frameRequests(wram),
    { portraitOffset, portraitBank } = servicePointers(wram),
    portraits = [{ colours: { token: 0x8c1003 } }, { colours: { token: 0x8c2003 } }],
    mem = { wram, gameContent: { dialogContent: { portraits } } },
    sent = [];
  const video = { startVramTransfer() {}, sendPalette: (source) => sent.push(source) };
  for (const pointer of [2, 1, 3, 0x1000]) {
    portraitRequest[0] = 0;
    portraitOffset[0] = pointer;
    portraitBank[0] = 0x8c;
    uploadPortraitGraphics(mem, { video });
  }
  // Past the loaded portraits the pointer is an original record address.
  assert.deepEqual(sent, [0x8c2003, 0x8c1003, 0x8c0006, 0x8c1003]);
});
test('a palette cycle restores a waiting portrait channel before sampling the upload', () => {
  const { wram } = fixture(),
    mem = { wram },
    { paletteRequestPointer, portraitRequest, portraitPaletteStart } = frameRequests(wram),
    { portraitOffset } = servicePointers(wram),
    sent = [];
  paletteRequestPointer[0] = 0xfe10;
  paletteBuffers(wram).paletteBytes[0] = 2;
  portraitRequest[0] = 0xffff;
  const video = {
    sendPaletteStep(source, bytes) {
      sent.push(['cycle', source, bytes]);
      portraitRequest[0] = 0;
    },
    setUpVramTransfer(source, bytes) {
      assert.equal(paletteRequestPointer[0], 0);
      sent.push(['setup', source, bytes]);
      portraitRequest[0] = 0x800;
      mem.gameContent = { dialogContent: { portraits: [{ colours: { token: 0x8c1234 } }] } };
    },
    startVramTransfer(address) {
      sent.push(['tiles', address]);
      portraitOffset[0] = 1;
      portraitPaletteStart[0] = 0xa1;
    },
    sendPalette(source, colour) {
      sent.push(['colours', source, colour]);
      assert.equal(portraitRequest[0], 0x800);
    },
    setDisplay() {},
    setMainLayers() {},
    setSubLayers() {},
    setMainWindowLayers() {},
    enableHdma() {},
    hideFirstSprite() {},
  };
  video.video = video;
  updateGameFrame({ a: { mem, video, busRead: () => 0 } });
  assert.deepEqual(sent, [
    ['cycle', 0x8bfe10, 2],
    ['setup', 0x7f5250, 0x1000],
    ['tiles', 0x800],
    ['colours', 0x8c1234, 0xa1],
  ]);
  assert.equal(portraitRequest[0], 0xffff);
});
test('palette cycle uses its slot but sends the shared length and acknowledges after output', () => {
  const { wram } = fixture(),
    { paletteRequestPointer, paletteRequestSlot } = frameRequests(wram),
    { paletteBytes, paletteDirection } = paletteBuffers(wram),
    mem = { wram };
  assert.equal(uploadPaletteCycleStep(mem, {}), false);
  paletteRequestPointer[0] = 0xfe10;
  paletteRequestSlot[0] = 1;
  assert.throws(() => uploadPaletteCycleStep(mem, { video: {} }), {
    reason: 'state_index_open',
    name: 'paletteDirection',
    index: 0.5,
  });
  assert.equal(paletteRequestPointer[0], 0xfe10);
  paletteRequestSlot[0] = 2;
  paletteBytes.set([6, 8]);
  paletteDirection[1] = 0xab23;
  let sent;
  const video = {
    sendPaletteStep(...args) {
      sent = args;
      assert.equal(paletteRequestPointer[0], 0xfe10);
      throw Error('cycle output failed');
    },
  };
  assert.throws(() => uploadPaletteCycleStep(mem, { video }), /cycle output failed/);
  assert.deepEqual(sent, [0x8bfe10, 6, 0x23]);
  assert.equal(paletteRequestPointer[0], 0xfe10);
  video.sendPaletteStep = () => {
    paletteRequestPointer[0] = 0xfe12;
  };
  assert.equal(uploadPaletteCycleStep(mem, { video }), true);
  assert.equal(paletteRequestPointer[0], 0);
});
test('frame queue retains reverse order and partial writes on failure', () => {
  const { wram, raw } = fixture(),
    mem = new VmMemory(cartridge.rom, wram, null),
    { jobs } = frameRequests(wram),
    { uploadIndex } = objectWork(wram),
    sent = [];
  jobs[0] = 1;
  uploadIndex[0] = 2;
  for (const offset of [0, 2]) {
    // Object characters 401 and 403 (bank 8F), tile slot positions 0 and 2.
    raw.write16Bank0(W.PICTURE_UPLOAD_SOURCES + offset, 0x401 + offset);
    raw.write16Bank0(W.PICTURE_UPLOAD_SLOTS + offset, offset);
  }
  const video = {
    sendVramRecord(source, bytes, address) {
      sent.push([source, bytes, address]);
      if (sent.length === 1) raw.write16Bank0(W.PICTURE_UPLOAD_SOURCES, 2);
      else throw new Error('output failed');
    },
  };
  assert.throws(() => uploadPictureRecords(mem, { video }), /output failed/);
  assert.deepEqual(
    sent.map(([source, , address]) => [source, address]),
    [
      [0x8f00c0, 0x20],
      [0x8e0080, 0],
    ],
  );
  assert.deepEqual([uploadIndex[0], jobs[0]], [2, 1]);
  video.sendVramRecord = () => {};
  uploadPictureRecords(mem, { video });
  assert.deepEqual([uploadIndex[0], jobs[0]], [0xfffe, 1]);
  const oddIndex = 0x2000 - W.PICTURE_UPLOAD_SOURCES - 1;
  uploadIndex[0] = oddIndex;
  assert.throws(
    () => uploadPictureRecords(mem, { video }),
    (error) =>
      error.reason === 'state_index_open' &&
      error.name === 'sourcesUploadRecords' &&
      error.index === oddIndex,
  );
  assert.deepEqual([uploadIndex[0], jobs[0]], [oddIndex, 1]);
});
test('sprite output closes the mailbox only after successful output', () => {
  const { wram } = fixture(),
    { jobs } = frameRequests(wram);
  uploadSprites(wram, {});
  jobs[0] = 1;
  const video = {
    sendOamBuffer() {
      assert.equal(jobs[0], 1);
      throw Error('sprite output failed');
    },
  };
  assert.throws(() => uploadSprites(wram, { video }), /sprite output failed/);
  assert.equal(jobs[0], 1);
  video.sendOamBuffer = () => {
    jobs[0] = 2;
  };
  uploadSprites(wram, { video });
  assert.equal(jobs[0], 0);
});
test('scene palette count is captured and backdrop is read after output', () => {
  const { wram, raw } = fixture(),
    { paletteUpload, paletteCount } = frameRequests(wram),
    sent = [];
  paletteUpload[0] = 1;
  uploadScenePalettes(wram, { video: {} });
  assert.equal(paletteUpload[0], 1);
  paletteCount[0] = 2;
  raw.write16Bank0(W.SCENE_PALETTE_LIST + 4, 2);
  raw.write16Bank0(W.SCENE_PALETTE_LIST + 2, 1);
  uploadScenePalettes(wram, {
    video: {
      sendPalette(source, colour) {
        sent.push([source, colour]);
        paletteCount[0] = 0;
        raw.write16Bank0(W.SCENE_PALETTE_LIST + 2, 3);
        sceneRoomState(wram).backdrop[0] = 0x1234;
      },
      setColour(index, colour) {
        assert.deepEqual([index, colour], [0, 0x1234]);
      },
    },
  });
  assert.deepEqual(sent, [
    [0x8cf664, 33],
    [0x8cf684, 17],
  ]);
  assert.equal(paletteUpload[0], 0);

  paletteUpload[0] = 1;
  paletteCount[0] = 8;
  assert.throws(
    () => uploadScenePalettes(wram, { video: {} }),
    (error) => error.reason === 'state_index_open' && error.index === 8,
  );
  assert.equal(paletteUpload[0], 1);
});
test('object palette upload continues into live slots and preserves odd reads', () => {
  const { wram } = fixture(),
    { jobs, objectPaletteBytes } = frameRequests(wram),
    { objectPaletteList, objectPaletteSlots } = paletteBuffers(wram),
    sent = [];
  jobs[0] = 1;
  objectPaletteBytes[0] = 0x14;
  objectPaletteList[7] = 0x2233;
  objectPaletteSlots[1] = 0x1003;
  const video = {
    sendPalette(source, colour) {
      sent.push([source, colour]);
      objectPaletteBytes[0] = 0;
      objectPaletteSlots[0] = 2;
    },
  };
  uploadObjectPalettes(wram, { video });
  assert.equal(sent.length, 10);
  assert.deepEqual(sent.slice(0, 2), [
    [0x8df1eb, 0x111],
    [0x8df1da, 0x101],
  ]);

  sent.length = 0;
  objectPaletteBytes[0] = 0x11;
  uploadObjectPalettes(wram, { video });
  assert.equal(sent.length, 8);
  assert.deepEqual(sent[0], [0x8d13da, 0xf9]);

  objectPaletteBytes[0] = 0x9d;
  assert.throws(
    () => uploadObjectPalettes(wram, { video }),
    (error) => error.reason === 'continued_field_open' && error.offset === 0x9c,
  );
  assert.equal(objectPaletteBytes[0], 0x9d);
});
test('text frame requests remain live between outputs', () => {
  const { wram } = fixture(),
    requests = frameRequests(wram),
    sent = [];
  requests.tileUpload[0] = 1;
  requests.tileBytes[0] = 1;
  requests.clearTile[0] = 0x1ffe;
  const video = {
    clearVramChunk(source, bytes, address) {
      sent.push(['clear', bytes, address]);
      assert.equal(requests.tileUpload[0], 0);
      assert.equal(requests.clearTile[0], 0x213e);
      requests.mapUpload[0] = 1;
    },
    copyWramToVram(source, bytes, address) {
      sent.push(['copy', bytes, address]);
      requests.bufferUpload[0] = 1;
      requests.bufferBytes[0] = 5;
      requests.bufferTile[0] = 0x27;
      if (bytes === 5) {
        requests.bufferReadback[0] = 1;
        requests.bufferTile[0] = 0x28;
      }
    },
    readVramToWram(address, bytes) {
      sent.push(['read', bytes, address]);
    },
  };
  clearTextTiles(wram, { video });
  assert.deepEqual(sent, [
    ['clear', 1, 0x4ff0],
    ['copy', 0x740, 0x7800],
    ['copy', 5, 0x5138],
    ['read', 16, 0x5140],
  ]);
  assert.deepEqual(
    [requests.mapUpload[0], requests.bufferUpload[0], requests.bufferReadback[0]],
    [0, 0, 0],
  );
});
test('a failed text tile chunk leaves the next chunk ready at the wrapped tile', () => {
  const { wram } = fixture(),
    { tileUpload, tileBytes, clearTile } = frameRequests(wram),
    sent = [];
  tileUpload[0] = 1;
  tileBytes[0] = 0x1403;
  clearTile[0] = 0xfffe;
  const video = {
    clearVramChunk(source, bytes, address) {
      sent.push([bytes, address]);
      if (sent.length === 1) throw Error('tile output failed');
    },
  };
  assert.throws(() => clearTextTiles(wram, { video }), /tile output failed/);
  assert.deepEqual([tileUpload[0], tileBytes[0], clearTile[0]], [1, 3, 0x13e]);
  clearTextTiles(wram, { video });
  assert.deepEqual(sent, [
    [0x1400, 0x4ff0],
    [3, 0x59f0],
  ]);
  assert.deepEqual([tileUpload[0], tileBytes[0], clearTile[0]], [0, 3, 0x27e]);
});
test('frame display reads remain live after each output and input latch', () => {
  const { wram } = fixture(),
    display = gameFrameState(wram),
    sent = [];
  frameRequests(wram).portraitRequest[0] = 0xffff;
  const video = {
    hideFirstSprite() {},
    setDisplay(value) {
      sent.push(value);
      setScreenShadow(wram, 'mainLayers', 0xab03);
    },
    setMainLayers(value) {
      sent.push(value);
      setScreenShadow(wram, 'subLayers', 0xcd04);
    },
    setSubLayers(value) {
      sent.push(value);
      setScreenShadow(wram, 'windowLayers', 0xef05);
    },
    setMainWindowLayers(value) {
      sent.push(value);
      setScreenShadow(wram, 'programs', 0x1206);
    },
    enableHdma(value) {
      sent.push(value);
    },
  };
  video.video = video;
  setScreenShadow(wram, 'brightness', 0xab07);
  display.fade = 2;
  display.fadeFrames = 1;
  updateGameFrame({
    a: {
      mem: { wram },
      video,
      busRead(address) {
        if (address !== 0x4218) return 0;
        setScreenShadow(wram, 'brightness', 0xab09);
        return 0x1234;
      },
    },
  });
  assert.deepEqual(sent, [0x80, 10, 3, 4, 5, 6]);
  assert.equal(screenShadow(wram, 'brightness'), 0xab0a);
  assert.equal(display.padHeld, 0x1234);
});
