import { sceneStacks } from '../src/platform/scene-stack-buffers.mjs';
import {
  sceneMaps,
  detachSceneMaps,
  SCENE_MAP_FIELDS,
} from '../src/platform/scene-map-buffers.mjs';
import { storageContract } from './state-storage-contract.mjs';
import {
  frontendBufferByte,
  frontendBufferWord,
  setFrontendBufferByte,
  setFrontendBufferWord,
} from '../src/platform/frontend-map-buffers.mjs';
import { withBases } from './state-layout-fields.mjs';
import { STATE_LAYOUT } from '../src/state/state-layout.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { VmMemory } from '../src/vm/memory.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps, detachCameraMaps } from '../src/state/camera-maps.mjs';
import { readStateByte, writeStateByte, fillStateBytes } from '../src/state/objects.mjs';
import { COLLISION_FIELDS } from '../src/state/collision.mjs';
import { OBJECT_FIELDS, OBJECT_SLOTS } from '../src/state/objects.mjs';
import { toWram, restoreWram } from './to-wram.mjs';
import { newPicture, setLiveChannels } from './picture-fixture.mjs';
import { pictureState } from './lift-function-harness.mjs';
import { updateTileBuffers } from '../src/game/camera-scroll.mjs';
import { uploadMapEdges } from '../src/platform/map-edges.mjs';
import { detachMapEdges } from '../src/platform/map-edge-buffers.mjs';
import {
  CAMERA_X,
  CAMERA_Y,
  CAMERA_SPEED_X,
  CAMERA_SPEED_Y,
  CAMERA_BOX,
  SCENE_LAYER_HIGH,
  SCENE_LAYER_BYTES,
  MENU_FONT_TILES,
  MENU_TILEMAP,
  TITLE_PALETTE,
  TILE_STACK_FIRST,
  TILE_STACK_LAST,
} from '../src/data/wram.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
const WRAM = 0x7e0000,
  VALUE = 0x1234;
const memory = () => new VmMemory(cartridgeImage());

test('camera and map fields own disjoint bytes and import and project every entry', () => {
  const mem = memory();
  mem.wram.fill(0xa5);
  const before = mem.wram.slice(),
    table = detachCameraMaps(mem.wram),
    occupied = new Set();
  for (const base of Object.values(OBJECT_FIELDS))
    for (let n = 0; n < OBJECT_SLOTS * 2; n++) occupied.add(base + n);
  for (const { base, count, stride } of Object.values(withBases(COLLISION_FIELDS)))
    for (let i = 0; i < count; i++) for (let n = 0; n < 2; n++) occupied.add(base + i * stride + n);
  for (const [name, { base, count, bytes }] of Object.entries(withBases(CAMERA_MAP_FIELDS))) {
    assert.notEqual(table[name].buffer, mem.wram.buffer);
    for (let i = 0; i < count; i++) {
      assert.equal(table[name][i], bytes === 1 ? 0xa5 : 0xa5a5);
      table[name][i] = (VALUE + i) & (bytes === 1 ? 0xff : 0xffff);
      for (let n = 0; n < bytes; n++) {
        const at = base + i * bytes + n;
        assert.equal(occupied.has(at), false, name + ':' + at.toString(16));
        occupied.add(at);
        assert.equal(mem.read8(WRAM + at), (table[name][i] >>> (n * 8)) & 0xff);
      }
    }
  }
  const snapshot = toWram(mem);
  assert.deepEqual(mem.wram, before);
  assert.equal(detachCameraMaps(mem.wram), table);
  assert.deepEqual(toWram(mem), snapshot);
  const target = memory();
  detachCameraMaps(target.wram);
  restoreWram(target, snapshot);
  assert.deepEqual(toWram(target), snapshot);
  assert.throws(() => restoreWram(target, new Uint8Array(1)), /wram_snapshot_size_required/);
  assert.deepEqual(toWram(target), snapshot);
});

test('frontend aliases, odd menu words and stack boundary words share the detached fields', () => {
  const mem = memory(),
    table = sceneStacks(mem.wram);
  for (const at of [MENU_FONT_TILES, MENU_TILEMAP, TITLE_PALETTE]) {
    mem.write16(at, VALUE);
    assert.equal(mem.read16(at), VALUE);
    assert.equal(mem.wram[at - WRAM], 0);
  }
  const layers = sceneMaps(mem.wram);
  assert.equal(layers.layerHigh[0], VALUE);
  const menuOffset = MENU_TILEMAP - WRAM - STATE_LAYOUT.cameraMaps.layerLow;
  assert.equal(layers.layerLow[menuOffset >>> 1], 0x3400);
  assert.equal(layers.layerLow[(menuOffset >>> 1) + 1], 0x12);
  mem.write16(WRAM + TILE_STACK_FIRST + TILE_STACK_LAST + 1, VALUE);
  assert.equal(table.stackFirst.at(-1), 0x3400);
  assert.equal(table.stackSecond[0], 0x12);
  assert.equal(writeStateByte(mem.wram, SCENE_LAYER_HIGH, 0x156), 0x156);
  assert.equal(readStateByte(mem.wram, SCENE_LAYER_HIGH), 0x56);
  fillStateBytes(mem.wram, 0, SCENE_LAYER_HIGH, SCENE_LAYER_HIGH + 2 * SCENE_LAYER_BYTES);
  assert.ok(layers.layerHigh.every((v) => v === 0));
  assert.ok(layers.layerLow.every((v) => v === 0));
});

test('camera box is exactly three bytes and its odd high word crosses pointer and bank', () => {
  const mem = memory(),
    table = detachCameraMaps(mem.wram);
  mem.write16(WRAM + CAMERA_BOX, VALUE);
  mem.write16(WRAM + CAMERA_BOX + 1, 0x8a56);
  assert.deepEqual([...table.box], [0x34, 0x56, 0x8a]);
  assert.equal(mem.read16(WRAM + CAMERA_BOX + 1), 0x8a56);
  assert.equal(mem.read16(0x800000 + CAMERA_BOX + 1), 0x8a56);
  mem.write16(WRAM + CAMERA_BOX + 2, 0x9abc);
  assert.equal(table.box[2], 0xbc);
  assert.equal(mem.wram[CAMERA_BOX + 3], 0x9a);
});

for (const [x, y, dx, dy] of [
  [31, 31, 4, 4],
  [65, 65, -4, -4],
  [0, 0, -4, -4],
  [0x7ff, 0x47b, 4, 4],
])
  test('camera movement and edge uploads retain state at ' + [x, y, dx, dy], () => {
    const reference = memory(),
      live = memory();
    // Deterministic layer data exercises all copy offsets, including wrapped edges.
    for (let n = 0; n < 2 * SCENE_LAYER_BYTES; n++)
      reference.wram[SCENE_LAYER_HIGH + n] = (n * 13 + 7) & 0xff;
    for (const [at, value] of [
      [CAMERA_X, x],
      [CAMERA_Y, y],
      [CAMERA_SPEED_X, dx & 0xffff],
      [CAMERA_SPEED_Y, dy & 0xffff],
    ])
      reference.write16(WRAM + at, value);
    restoreWram(live, toWram(reference));
    detachCameraMaps(live.wram);
    const rawBefore = live.wram.slice(),
      writes = [];
    for (const mem of [reference, live]) {
      updateTileBuffers(mem.wram);
      // The edge uploads as the picture they leave.
      const picture = setLiveChannels(newPicture(mem));
      uploadMapEdges(mem.wram, picture);
      writes.push(pictureState(picture));
    }
    assert.deepEqual(toWram(live), toWram(reference));
    assert.deepEqual(writes[1], writes[0]);
    for (const { base, count, bytes } of Object.values(withBases(CAMERA_MAP_FIELDS)))
      assert.deepEqual(
        live.wram.subarray(base, base + count * bytes),
        rawBefore.subarray(base, base + count * bytes),
      );
  });

test('rightmost camera column wraps its output and reads through both source boundaries', () => {
  const { wram } = memory(),
    maps = cameraMaps(wram),
    { layerLow } = sceneMaps(wram),
    { stackFirst } = sceneStacks(wram),
    edges = detachMapEdges(wram);
  const low = Array.from({ length: 32 }, (_, i) => 0x1000 + i),
    stacks = Array.from({ length: 32 }, (_, i) => 0x8000 + i);
  layerLow.set(low, 2);
  stackFirst.set(stacks, 2);
  maps.x[0] = 0x7ff;
  maps.y[0] = 0x20;
  maps.speedX[0] = 4;
  maps.columnPending[0] = 7;
  updateTileBuffers(wram);
  assert.equal(maps.columnTile[0], 0);
  assert.equal(maps.columnPending[0], 8);
  assert.deepEqual([...edges.columnHigh], [...low.slice(-2), ...low.slice(0, -2)]);
  assert.deepEqual([...edges.columnLow], [...stacks.slice(-2), ...stacks.slice(0, -2)]);
});

test('map output acknowledges completed edges and samples the next edge and axis live', () => {
  const { wram } = memory(),
    maps = cameraMaps(wram),
    sent = [];
  maps.columnPending[0] = 1;
  maps.columnTile[0] = 5;
  const video = {
    transfer(channel, { address }) {
      sent.push(address);
      if (address === 0x7405) {
        maps.rowPending[0] = 0x100;
        maps.rowTile[0] = 9;
      }
      if (address === 0x7520) throw Error('low row failed');
    },
    setHorizontalScroll(layer, x) {
      sent.push(['x', x]);
      maps.x[0] = 0;
      maps.y[0] = 0x448;
    },
    setVerticalScroll(layer, y) {
      sent.push(['y', y]);
      maps.y[0] = 0;
    },
  };
  assert.throws(() => uploadMapEdges(wram, { video }), /low row failed/);
  assert.deepEqual(sent, [0x7005, 0x7405, 0x7120, 0x7520]);
  assert.equal(maps.columnPending[0], 0);
  assert.equal(maps.rowPending[0], 0x100);

  video.transfer = (channel, { address }) => sent.push(address);
  maps.x[0] = 0x3fc;
  sent.length = 0;
  uploadMapEdges(wram, { video });
  assert.equal(maps.rowPending[0], 0);
  assert.deepEqual(sent, [0x7120, 0x7520, ['x', 255], ['x', 255], ['y', 18], ['y', 18]]);
});

test('fixtures and the live loop keep camera and tile maps resident', () => {
  const mem = memory();
  mem.write16(WRAM + CAMERA_X, VALUE);
  assert.equal(cameraMaps(mem.wram).x[0], VALUE);
  assert.equal(mem.wram[CAMERA_X], 0);
  assert.equal(toWram(mem)[CAMERA_X], VALUE & 0xff);
  const game = new LiveGame({ rom: cartridgeImage() });
  cameraMaps(game.memory.wram).x[0] = VALUE;
  assert.equal(game.memory.read16(WRAM + CAMERA_X), VALUE);
  assert.equal(game.memory.wram[CAMERA_X], 0);
});

test('frontend buffers use the scene layer storage and stop past the layer', () => {
  const mem = new VmMemory(cartridgeImage());
  setFrontendBufferByte(mem.wram, 'introWindow', 1, 0x12);
  setFrontendBufferWord(mem.wram, 'introMap', 2, 0x3456);
  setFrontendBufferByte(mem.wram, 'prologueMap', 0x7ff, 0x78);
  assert.equal(mem.read8(0x7e8ea9), 0x12);
  assert.equal(mem.read16(0x7e76aa), 0x3456);
  assert.equal(mem.read8(0x7e4ea8 + 0x7ff), 0x78);
  assert.equal(frontendBufferByte(mem.wram, 'introWindow', 1), 0x12);
  assert.equal(frontendBufferWord(mem.wram, 'introMap', 2), 0x3456);
  // The intro window table starts 0x1800 bytes into the 0x3000-byte low layer.
  const stop = { reason: 'state_index_open' };
  assert.throws(() => frontendBufferByte(mem.wram, 'introWindow', 0x1800), stop);
  assert.throws(() => setFrontendBufferByte(mem.wram, 'introMap', -1, 0), stop);
});

test('platform scene maps import, route, project and restore every shared layer word', () => {
  storageContract(SCENE_MAP_FIELDS, detachSceneMaps);
});
