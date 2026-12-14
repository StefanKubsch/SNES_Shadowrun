import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory } from './state-storage-contract.mjs';
import {
  prepareMenuTitleColours,
  fadeTitleColours,
  animateMenuTitleColours,
  menuTitleColourState,
} from '../src/platform/menu-title-colours.mjs';
import { menuColour, setMenuColour } from '../src/platform/start-menu-video.mjs';
import { startMenuState } from '../src/state/start-menu.mjs';

function fixture() {
  const mem = blankMemory(),
    values = Array.from({ length: 64 }, (_, n) => (n * 379) & 0x7fff);
  mem.gameContent = {
    paletteRanges: [{ token: 0x85ebc0, end: 0x85ec40, values }],
    frontendTables: {
      menu: {
        fadeShifts: { values: [0, 1, 2, 3, 4, 16] },
        fadeMasks: { values: [0x7fff, 0x3def, 0x1ce7, 0x0c63, 0x0421, 0] },
      },
    },
  };
  return { mem, values };
}
function* wait() {
  yield 'frame';
}

test('menu title prepares and fades every colour with word-width shifts', () => {
  const { mem, values } = fixture();
  prepareMenuTitleColours(mem);
  for (let n = 0; n < 64; n++) assert.equal(menuColour(mem, n), n < 16 ? values[n] : 0x7fff);
  for (let step = 0; step < 12; step++) {
    fadeTitleColours(mem, step);
    const entry = step >>> 1,
      shift = mem.gameContent.frontendTables.menu.fadeShifts.values[entry],
      mask = mem.gameContent.frontendTables.menu.fadeMasks.values[entry];
    for (let n = 16; n < 64; n++) {
      let expected = (values[n] ^ 0x7fff) & mask;
      for (let bit = 0; bit < shift; bit++) expected = Math.floor(expected / 2);
      assert.equal(menuColour(mem, n), expected ^ 0x7fff);
    }
  }
});

test('menu title preserves waits, gradient tail, shared cursor and live video', () => {
  const { mem } = fixture();
  prepareMenuTitleColours(mem);
  const colour = menuColour(mem, 8),
    state = menuTitleColourState(mem.wram),
    oldCalls = [],
    newCalls = [];
  const m = { mem, video: { setMainLayers: (value) => oldCalls.push(value) } },
    sequence = animateMenuTitleColours(m, wait);
  const initialise = sequence.next().value;
  assert.equal(state.titleBaseColour, 0);
  initialise();
  assert.equal(startMenuState(mem).cursor, colour);
  for (let n = 15; n >= 8; n--) {
    assert.equal(sequence.next().value, 'frame');
    assert.equal(sequence.next().value, 'frame');
    const action = sequence.next().value;
    assert.equal(state.titleColour, (colour + (15 - n) * 0x863) & 0xffff);
    action();
    assert.equal(menuColour(mem, n), (colour + (16 - n) * 0x863) & 0xffff);
    if (n <= 12) assert.equal(menuColour(mem, n + 3), colour);
  }
  for (let step = 0; step < 12; step++) {
    assert.equal(sequence.next().value, 'frame');
    const action = sequence.next().value;
    m.video = { setMainLayers: (value) => newCalls.push(value) };
    action();
    if (step >= 6) assert.equal(menuColour(mem, 10 - ((step - 6) >>> 1)), colour);
  }
  assert.equal(sequence.next().done, true);
  assert.deepEqual(oldCalls, []);
  assert.deepEqual(newCalls, Array(12).fill(7));
  assert.equal(menuTitleColourState(mem.wram), state);
});

test('menu title retains the descending write prefix when a palette source fails', () => {
  const { mem, values } = fixture(),
    failure = new Error('palette source');
  for (let n = 16; n < 64; n++) setMenuColour(mem, n, 0x1234);
  mem.gameContent.paletteRanges[0].values = new Proxy(values, {
    get(target, key) {
      if (key === '62') throw failure;
      return target[key];
    },
  });
  assert.throws(
    () => fadeTitleColours(mem, 0),
    (error) => error === failure,
  );
  assert.equal(menuColour(mem, 63), values[63]);
  assert.equal(menuColour(mem, 62), 0x1234);
  assert.equal(menuColour(mem, 16), 0x1234);
});

test('menu title stops at a failed wait without publishing the next light step', () => {
  const { mem } = fixture();
  prepareMenuTitleColours(mem);
  const state = menuTitleColourState(mem.wram),
    sequence = animateMenuTitleColours({ mem }, wait),
    failure = new Error('wait');
  sequence.next().value();
  assert.equal(sequence.next().value, 'frame');
  const colour = state.titleColour,
    previous = menuColour(mem, 15);
  assert.throws(
    () => sequence.throw(failure),
    (error) => error === failure,
  );
  assert.equal(state.titleColour, colour);
  assert.equal(menuColour(mem, 15), previous);
});
