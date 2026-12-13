import { cutsceneBufferAddress } from '../src/platform/cutscene-buffers.mjs';
import test from 'node:test';
import { frontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachSpriteBuffer } from '../src/platform/sprite-buffer.mjs';
import { cutsceneState, CUTSCENE_RESOURCES as R } from '../src/state/cutscene.mjs';
import { CUTSCENE_ANIMATIONS, drawSprites } from '../src/cutscene/cutscene-animation.mjs';
import { setCutsceneSprite, setCutsceneSpritesLarge } from '../src/platform/cutscene-sprites.mjs';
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
  drawSprites(m, 0x12ff);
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
  drawSprites(m, 0x12ff);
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
test(`credits empty page retains send-before-clear and page timer`, () => {
  const m = fixture(),
    state = cutsceneState(m.wram),
    sent = [];
  state.held = 0xffff;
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
});
