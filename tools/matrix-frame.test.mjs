import { matrixPresentationState } from '../src/platform/matrix-presentation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import { presentMatrixFrame } from '../src/platform/matrix-frame.mjs';

function fixture() {
  const { a } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  const calls = [];
  const video = Object.fromEntries(
    [
      'copySpritesToOam',
      'setColours',
      'setVerticalScroll',
      'setScroll',
      'fillVramWords',
      'setVramWord',
    ].map((name) => [name, (...args) => calls.push([name, ...args])]),
  );
  const state = matrixSceneState(a.mem),
    presentation = matrixPresentationState(a.mem.wram);
  state.copiesPending = 0;
  return {
    m: {
      mem: a.mem,
      wram: a.mem.wram,
      video,
      tables: { blinkColours: { values: [0x1234, 0x5678] } },
    },
    state,
    presentation,
    calls,
  };
}

test('Matrix frame keeps both blink cadences and palette/cursor output order', () => {
  const { m, state, presentation, calls } = fixture();
  for (let frame = 0; frame < 32; frame++) {
    calls.length = 0;
    state.randomState = frame;
    presentation.colourCycleA = 0;
    presentation.colourCycleB = 2;
    presentation.textCursorShown = 3;
    state.textCursor = 9;
    presentMatrixFrame(m);
    assert.deepEqual(
      calls.filter((row) => row[0] === 'setColours'),
      [
        ['setColours', 0, 0, 0x1e0],
        ['setColours', 5, 0x3e0],
        ...(frame % 16 === 0 ? [['setColours', 9, 0x1234]] : []),
        ...(frame % 8 === 0 ? [['setColours', 13, 0x5678]] : []),
      ],
    );
    assert.equal(presentation.colourCycleA, frame % 16 === 0 ? 2 : 0);
    assert.equal(presentation.colourCycleB, frame % 8 === 0 ? 0 : 2);
    assert.deepEqual(calls.slice(-2), [
      ['setVramWord', 0x803, 0],
      ['setVramWord', 0x809, 0x2c02],
    ]);
  }
});

test('Matrix frame acknowledges each blink only after successful output', () => {
  const { m, state, presentation } = fixture(),
    failure = new Error('colour output');
  state.randomState = 0;
  presentation.colourCycleA = 0;
  presentation.colourCycleB = 2;
  m.video.setColours = (index) => {
    if (index === 13) throw failure;
  };
  assert.throws(
    () => presentMatrixFrame(m),
    (error) => error === failure,
  );
  assert.equal(presentation.colourCycleA, 2);
  assert.equal(presentation.colourCycleB, 2);
});

test('Matrix frame reads the cursor after queued transfers and publishes before drawing', () => {
  const { m, state, presentation } = fixture(),
    failure = new Error('cursor output');
  state.randomState = 1;
  presentation.textCursorShown = 3;
  state.textCursor = 9;
  state.copiesPending = 1;
  m.video.copyToVram = () => {
    state.textCursor = 0x66;
  };
  m.video.setVramWord = (address, value) => {
    if (value) {
      assert.equal(state.copiesPending, 0);
      assert.equal(presentation.textCursorShown, 0x66);
      assert.equal(address, 0x866);
      throw failure;
    }
  };
  assert.throws(
    () => presentMatrixFrame(m),
    (error) => error === failure,
  );
});
