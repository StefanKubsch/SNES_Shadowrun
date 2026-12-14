import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { titleState } from '../src/state/title.mjs';
import { TITLE_RESOURCES as R } from '../src/platform/title-buffers.mjs';
import { drawPrologueLine, moveTitleWindow } from '../src/frontend/title.mjs';
import { frontendBufferAddress } from '../src/platform/frontend-map-buffers.mjs';
import { INTRO_WINDOW_ENTRY_BYTES } from '../src/platform/scene-window.mjs';
import {
  clearTitleScrollColours,
  fadeTitleBlend,
  scrollTitleAcross,
  scrollTitleDown,
  uploadTitlePanMap,
  uploadTitleScrollMap,
} from '../src/platform/title-video.mjs';
const fixture = () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectStorage(mem.wram);
  detachSceneRoom(mem.wram);
  detachFrontend(mem.wram);
  return mem;
};
test(`prologue retains centring, end delay and title workspace aliases`, () => {
  const mem = fixture(),
    state = titleState(mem.wram),
    text = R.sourceBase + R.prologueText;
  mem.write8(text, 65);
  mem.write8(text + 1, 0);
  mem.write8(text + 2, 0);
  mem.write16(R.prologueFont + (65 - 32) * 2, 0xc065);
  mem.write16(R.prologueMap + 0x780, 0x9999);
  drawPrologueLine(mem);
  assert.equal(mem.read16(R.prologueMap + 0x780), 0);
  assert.equal(mem.read16(R.prologueMap + 0x79e), 0xc065);
  assert.equal(state.prologueRead, 2);
  assert.equal(state.upload, 2);
  drawPrologueLine(mem);
  assert.equal(state.prologueRead, 2);
  assert.equal(state.prologueDelay, 4000);
  assert.equal(state.speed, 4000);
  state.position = 0xffff;
  assert.equal(state.prologueScroll, 0xffff);
});
test(`title window retains byte wrap and one-line early exit`, () => {
  const mem = fixture(),
    first = frontendBufferAddress('introWindow'),
    second = first + INTRO_WINDOW_ENTRY_BYTES,
    third = second + INTRO_WINDOW_ENTRY_BYTES;
  mem.write8(first, 0);
  mem.write8(second, 255);
  mem.write8(third, 123);
  moveTitleWindow(mem.wram);
  assert.deepEqual([mem.read8(first), mem.read8(second), mem.read8(third)], [255, 0, 0]);
  mem.write8(first, 1);
  mem.write8(second, 7);
  mem.write8(third, 8);
  moveTitleWindow(mem.wram);
  assert.deepEqual([mem.read8(first), mem.read8(second), mem.read8(third)], [1, 7, 8]);
});

test('a full prologue row advances the text without clearing the following row', () => {
  const mem = fixture(),
    state = titleState(mem.wram),
    text = R.sourceBase + R.prologueText;
  for (let n = 0; n < 32; n++) mem.write8(text + n, 65);
  mem.write8(text + 32, 0);
  mem.write16(R.prologueFont + 66, 0xffff);
  mem.write16(R.prologueMap + 0x7c0, 0x1234);
  drawPrologueLine(mem);
  assert.equal(state.prologueRead, 33);
  assert.equal(mem.read16(R.prologueMap + 0x780), 0xc0ff);
  assert.equal(mem.read16(R.prologueMap + 0x7be), 0xc0ff);
  assert.equal(mem.read16(R.prologueMap + 0x7c0), 0x1234);
});

test('title palette reads the mask and shift before writing colour words in descending order', () => {
  const events = [],
    palette = R.palette,
    title = {
      fadeMasks: { values: [] },
      fadeShifts: { values: [], frontier: 'test_missing_shift' },
    },
    mem = {
      gameContent: { frontendTables: { title } },
      write8: (address, value) => events.push([address - palette, value]),
    };
  Object.defineProperty(title.fadeMasks.values, 5, {
    get() {
      events.push('mask');
      return 0x7fff;
    },
  });
  assert.throws(() => fadeTitleBlend(mem, 23), { reason: 'test_missing_shift', index: 5 });
  assert.deepEqual(events, ['mask']);
  Object.defineProperty(title.fadeShifts.values, 5, {
    get() {
      events.push('shift');
      return 3;
    },
  });
  const writes = Array.from({ length: 48 }, (_, index) => {
    const at = (47 - index) * 2;
    return [
      [at, 0],
      [at + 1, 0],
    ];
  }).flat();
  events.length = 0;
  fadeTitleBlend(mem, 23);
  assert.deepEqual(events, ['mask', 'shift', ...writes]);
  events.length = 0;
  clearTitleScrollColours(mem);
  assert.deepEqual(events, writes);
});

test('title parallax replaces the middle scroll with the palette send at the threshold', () => {
  const writes = [],
    video = {
      setHorizontalScroll: (layer, value) => writes.push(['horizontal', layer, value]),
      setVerticalScroll: (layer, value) => writes.push(['vertical', layer, value]),
      transfer: (_channel, record) => writes.push([record.to, record.address, record.bytes]),
    };
  scrollTitleAcross(video, 0x0401);
  scrollTitleDown(video, 0x03bf);
  scrollTitleDown(video, 0x03c0);
  assert.deepEqual(writes, [
    ['horizontal', 1, 0x401],
    ['horizontal', 2, 0x100],
    ['horizontal', 3, 0x80],
    ['vertical', 1, 0xef],
    ['vertical', 2, 0x77],
    ['vertical', 1, 0xf0],
    ['cgram', 0x10, 0x60],
  ]);
});

test('title pan stops at the signed time and reads map words only on a match', () => {
  const events = [],
    values = new Proxy([4, 0x4000, 0x0100, 5, 0x4800, 0x0200, 0x8000], {
      get(words, index) {
        events.push(Number(index));
        return words[index];
      },
    }),
    mem = { gameContent: { frontendTables: { title: { panUploads: { values } } } } },
    video = { transfer: (_channel, map) => events.push([map.source, map.address]) };
  uploadTitlePanMap(mem, video, 6);
  assert.deepEqual(events, [0, 0, 3, 3, 6]);
  events.length = 0;
  uploadTitlePanMap(mem, video, 5);
  assert.deepEqual(events, [0, 0, 3, 3, 4, 5, [0x7e4800, 0x0200]]);
});

test('title vertical map upload guards alignment and publishes its cursor before record reads', () => {
  const state = { upload: 1 },
    events = [],
    values = new Proxy([8, 0x4000, 0x0100], {
      get(words, index) {
        events.push([Number(index), state.upload]);
        return words[index];
      },
    }),
    mem = { gameContent: { frontendTables: { title: { scrollUploads: { values } } } } },
    video = { transfer: (_channel, map) => events.push([map.source, map.address]) };
  assert.throws(() => uploadTitleScrollMap(mem, video, state, 9), {
    reason: 'title_table_index_frontier',
    upload: 1,
  });
  assert.deepEqual(events, []);
  state.upload = 0;
  uploadTitleScrollMap(mem, video, state, 8);
  assert.equal(state.upload, 0);
  uploadTitleScrollMap(mem, video, state, 9);
  assert.deepEqual(events, [
    [0, 0],
    [0, 0],
    [1, 6],
    [2, 6],
    [0x7e4000, 0x0100],
  ]);
});
