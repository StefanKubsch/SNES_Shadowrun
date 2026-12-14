import { sendStartMenuFrame } from '../src/platform/start-menu-video.mjs';
import { menuBuffer } from '../src/platform/start-menu-buffers.mjs';
import { menuTitleColourState } from '../src/platform/menu-title-colours.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { startMenuState } from '../src/state/start-menu.mjs';
import { updateStartMenuFrame, drawResumeMenu, moveArrow } from '../src/frontend/start-menu.mjs';
const fixture = () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
    { mem } = side.a;
  detachObjectStorage(mem.wram);
  detachSceneRoom(mem.wram);
  detachFrontend(mem.wram);
  return side;
};
test(`menu animation retains reverse carry and finished-frame random draw`, () => {
  const side = fixture(),
    state = startMenuState(side.a.mem);
  state.frameCounter = 0x100;
  state.randomLow = 0;
  state.randomHigh = 0;
  [23, 22, 0xffff, 1].forEach((frame, n) => {
    state.frame(n * 2).value = frame;
  });
  updateStartMenuFrame({ a: side.a }, 0);
  assert.deepEqual(
    [0, 2, 4, 6].map((offset) => state.frame(offset).value),
    [23, 23, 0, 2],
  );
  assert.equal(state.frameCounter, 0x101);
  assert.equal(state.randomLow, 0x2842);
  assert.equal(state.randomHigh, 0x5084);
  state.frameByte = 255;
  assert.equal(state.frameCounter, 0x1ff);
  state.frameByte++;
  assert.equal(state.frameCounter, 0x100);
});
test(`resume menu retains live disabled rows and arrow argument aliases`, () => {
  const side = fixture(),
    mem = side.a.mem,
    state = startMenuState(mem),
    m = { mem, wram: mem.wram };
  const visits = [];
  drawResumeMenu(m, 4, (slot) => {
    visits.push(slot);
    if (slot === 0) state.setDisabled(4, 0x1234);
    return slot !== 1;
  });
  assert.deepEqual(visits, [3, 2, 1, 0]);
  assert.equal(state.disabled(2), 0x400);
  assert.equal(state.disabled(4), 0x1234);
  assert.equal(state.textXor, 0);
  state.cursor = 0;
  moveArrow(m, 2, 0x81);
  assert.equal(state.cursor, 2);
  assert.equal(menuTitleColourState(mem.wram).titleColour, 2);
  assert.equal(state.text, 0x23);
});

test('menu frame samples its stripe gate after the palette and reads stripes live in reverse', () => {
  const { mem } = fixture().a,
    state = startMenuState(mem),
    stripes = menuBuffer(mem, 'stripes'),
    events = [],
    video = {
      copySpritesToOam: () => events.push('sprites'),
      transfer(_channel, record) {
        if (record.to === 'cgram') {
          events.push('palette');
          state.frameCounter = 1;
        } else if (record.bytes === 0x800) {
          events.push('map');
        } else if (record.bytes === undefined) {
          events.push('stripes');
          stripes.setWord(18, 0x1234);
        } else {
          events.push(record.source);
          stripes.setWord(16, 0x5678);
          state.frameCounter = 0;
        }
      },
    };
  assert.equal(state.frameCounter, 0);
  assert.equal(sendStartMenuFrame(mem, video, state), true);
  assert.equal(state.frameCounter, 0);
  assert.deepEqual(events, [
    'sprites',
    'map',
    'palette',
    'stripes',
    0x1234,
    0x5678,
    ...Array(8).fill(0),
  ]);
});
