import { cutsceneBuffer, cutsceneBufferAddress } from '../src/platform/cutscene-buffers.mjs';
import test from 'node:test';
import { frontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachSpriteBuffer } from '../src/platform/sprite-buffer.mjs';
import { cutsceneState, CUTSCENE_RESOURCES as R } from '../src/state/cutscene.mjs';
import { CUTSCENE_ANIMATIONS } from '../src/cutscene/cutscene-animation.mjs';
import {
  drawCutsceneSprites,
  setCutsceneSprite,
  setCutsceneSpritesLarge,
} from '../src/platform/cutscene-sprites.mjs';
import { showCutscenePitchScroll } from '../src/platform/cutscene-programs.mjs';
import { BG_2 } from '../src/constants/ppu.mjs';
const fixture = () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
    { mem } = side;
  detachObjectStorage(mem.wram);
  detachFrontend(mem.wram);
  detachCameraMaps(mem.wram);
  detachSpriteBuffer(mem.wram);
  return { mem, wram: mem.wram };
};
test('cutscene sprite encoding toggles existing flips and preserves size neighbours', () => {
  const m = fixture();
  for (const [mirror, picture, expected] of [
    [false, 0xc123, 0xc123],
    [true, 0xc123, 0x8123],
    [true, 0x2123, 0x6123],
  ]) {
    setCutsceneSprite(m.wram, 1, 0x12345, picture, mirror);
    assert.equal(frontendSpriteWord(m.wram, 'entries', 4), 0x2345);
    assert.equal(frontendSpriteWord(m.wram, 'entries', 6), expected);
  }
  setCutsceneSprite(m.wram, 0, 0x5678, 0xabcd, false);
  setCutsceneSpritesLarge(m.wram);
  assert.equal(frontendSpriteWord(m.wram, 'sizes', 0), 0x000a);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 0), 0x5678);
});
test('cutscene mirror keeps low-byte position arithmetic and descending part publication', () => {
  const m = fixture(),
    state = cutsceneState(m.wram);
  state.scene = 0x8000;
  const parts = m.mem.gameContent.cinematicTables.cutscene.spriteParts.values;
  drawCutsceneSprites(m, 0x12ff);
  for (let part = 0; part < 2; part++) {
    const offset = ((parts[part * 2] ^ 0xff) + 1) & 0xffff;
    assert.equal(frontendSpriteWord(m.wram, 'entries', part * 4), (offset + 0x12c1) & 0xffff);
    assert.equal(frontendSpriteWord(m.wram, 'entries', part * 4 + 2), parts[part * 2 + 1] ^ 0x4000);
  }
});
test('cutscene sprite flip is captured before live part reads change the scene', () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    reads = [];
  state.scene = 0x8000;
  const values = new Proxy([0x10, 0x2001, 0x20, 0x2002], {
    get(target, key) {
      reads.push(key);
      if (key === '2') state.scene = 0;
      return target[key];
    },
  });
  m.mem = { gameContent: { cinematicTables: { cutscene: { spriteParts: { values } } } } };
  drawCutsceneSprites(m, 0x12ff);
  assert.deepEqual(reads, ['2', '3', '0', '1']);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 4), 0x12e1);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 0), 0x12d1);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 6), 0x6002);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 2), 0x6001);
});
test(`portrait retains mixed-width arguments at the 128-frame boundary`, () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    scrolls = [];
  m.video = { setVerticalScroll: (...args) => scrolls.push(args) };
  state.argument = 0x12ff;
  state.animationStep = 0xab7f;
  state.counter = 0x3501;
  const run = CUTSCENE_ANIMATIONS.get(0xd146);
  run(m);
  assert.equal(state.argumentMoved, 0x1300);
  assert.equal(state.animationStep, 0xab80);
  assert.equal(frontendSpriteWord(m.mem.wram, 'entries', 0x1c), 0x8d74);
  assert.equal(frontendSpriteWord(m.mem.wram, 'entries', 0x1e), 0x3008);
  run(m);
  assert.equal(state.animationStep, 0xab80);
  assert.equal(state.counter, 0x34ff);
  assert.equal(frontendSpriteWord(m.mem.wram, 'entries', 0x1c), 0x8a76);
  assert.deepEqual(scrolls, [[BG_2, 0]]);
});
test('cutscene line scroll captures position and mirror before setup, then reads live speed', () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    program = cutsceneBuffer(m.mem, 'lineScroll'),
    address = cutsceneBufferAddress('lineScroll'),
    writes = [],
    calls = [],
    write = m.mem.write8.bind(m.mem);
  state.position = 0x1234;
  state.scene = 0x8000;
  state.speed = 6;
  state.scrollY = 0xffff;
  m.mem.write8 = (at, value) => {
    writes.push(at - address);
    write(at, value);
  };
  m.video = {
    transfer(channel, _record, fields) {
      calls.push([channel, ...fields]);
      if (fields[0] === 'source') {
        state.position = 0;
        state.scene = 0;
        state.speed = 9;
      }
    },
    setVerticalScroll: (layer, value) => calls.push([layer, value]),
    enableHdma: (mask) => calls.push(mask),
  };
  CUTSCENE_ANIMATIONS.get(0xd160)(m);
  assert.deepEqual(calls, [[6, 'source'], [BG_2, 255], [6, 'mode', 'target', 'bank'], 0xc0]);
  assert.deepEqual(writes.slice(0, 7), [0, 1, 2, 138, 135, 136, 137]);
  assert.deepEqual(writes.slice(-3), [3, 4, 5]);
  assert.equal(program.byte(0), 3);
  assert.equal(program.word(136), 0x00db);
  assert.equal(program.word(133), 0xddd9);
  assert.equal(state.scrollY, 0);
});

test('cutscene pitch scroll keeps the gap before its terminator', () => {
  const { mem, wram } = fixture(),
    state = cutsceneState(wram),
    program = cutsceneBuffer(mem, 'lineScroll'),
    video = { transfer() {}, setVerticalScroll() {}, enableHdma() {} };
  state.position = 0x1234;
  state.scene = 0;
  program.setWord(183, 0xaaff);
  program.setWord(186, 0x88ff);
  showCutscenePitchScroll(mem, wram, video);
  assert.equal(program.byte(0), 0x67);
  assert.equal(program.word(1), 0x24);
  assert.equal(program.word(4), 0x1329);
  assert.equal(program.byte(180), 1);
  assert.equal(program.word(183), 0xaaff);
  assert.equal(program.word(186), 0x8800);
});

test(`credits empty page retains send-before-clear and page timer`, () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    sent = [];
  state.held = 0xffff;
  state.position = 0x1234;
  state.speed = 6;
  state.counter = 0;
  state.animationStep = 0;
  m.mem.write16(R.sourceBase + R.creditsOffset, 0);
  m.mem.write16(cutsceneBufferAddress('textMap'), 0x5555);
  m.video = {
    transfer: (_channel, record) => {
      if (record.source === cutsceneBufferAddress('textMap'))
        sent.push(m.mem.read16(cutsceneBufferAddress('textMap')));
    },
    setVerticalScroll: () => {},
    enableHdma: () => {},
  };
  CUTSCENE_ANIMATIONS.get(0xd1f0)(m);
  assert.deepEqual(sent, [0x5555]);
  assert.equal(state.held, 0);
  assert.equal(state.counter, 500);
  assert.equal(state.animationStep, 0);
  assert.equal(m.mem.read16(cutsceneBufferAddress('textMap')), 0x2000);
  const program = cutsceneBuffer(m.mem, 'lineScroll');
  assert.equal(program.byte(0), 1);
  assert.equal(program.byte(3), 0x28);
  assert.equal(program.word(4), 0x3b6);
  assert.equal(program.word(7), 0x1db);
  assert.equal(program.byte(9), 0);
});

test('credits page centres each row and advances its text cursor past both terminators', () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    map = cutsceneBuffer(m.mem, 'textMap'),
    chars = cutsceneBuffer(m.mem, 'characterMap');
  m.video = { transfer() {}, setVerticalScroll() {}, enableHdma() {} };
  const page = [2, 0x21, 0xa0, 0, 0x1f, 0];
  page.forEach((value, index) => m.mem.write8(R.sourceBase + R.creditsOffset + index, value));
  chars.setByte(0, 0x11);
  chars.setByte(2, 0x22);
  chars.setByte(0xfe, 0x33);
  CUTSCENE_ANIMATIONS.get(0xd1f0)(m);
  assert.equal(state.animationStep, page.length);
  assert.deepEqual(
    [0x31c, 0x31e, 0x320, 0x322, 0x39e, 0x3a0].map((at) => map.word(at)),
    [0x2000, 0x2022, 0x2011, 0x2000, 0x2033, 0x2000],
  );
});

test('credits fade updates its two lines in order at both ends of a page', () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    layer = cutsceneBufferAddress('layerTable'),
    writes = [],
    write = m.mem.write8.bind(m.mem);
  m.video = { transfer() {}, setVerticalScroll() {}, enableHdma() {} };
  m.mem.write8 = (address, value) => {
    if (address >= layer && address < layer + 130) writes.push([address - layer, value]);
    write(address, value);
  };
  const run = CUTSCENE_ANIMATIONS.get(0xd1f0);
  for (const [counter, expected] of [
    [
      478,
      [
        [90, 1],
        [91, 0x17],
        [80, 1],
        [81, 0x17],
      ],
    ],
    [
      437,
      [
        [128, 1],
        [129, 0x17],
      ],
    ],
    [436, []],
    [65, []],
    [
      42,
      [
        [90, 1],
        [91, 0x13],
        [80, 1],
        [81, 0x13],
      ],
    ],
  ]) {
    writes.length = 0;
    state.counter = counter;
    run(m);
    assert.deepEqual(writes, expected);
    assert.equal(state.counter, counter - 1);
  }
});
