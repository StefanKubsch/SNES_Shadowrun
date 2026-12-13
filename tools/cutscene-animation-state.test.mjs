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
import { CUTSCENE_ANIMATIONS } from '../src/cutscene/cutscene-animation.mjs';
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
