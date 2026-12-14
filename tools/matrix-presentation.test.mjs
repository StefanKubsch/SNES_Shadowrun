import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixPresentationState } from '../src/platform/matrix-presentation.mjs';
import { OBJECT_FIELDS, objectTable } from '../src/state/objects.mjs';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import { matrixTextWindowState } from '../src/state/matrix-text.mjs';
import { resetTextWindow } from '../src/matrix/matrix-text.mjs';
import { selectMatrixTextPalette } from '../src/platform/matrix-text-video.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import { toWram } from './to-wram.mjs';

const fields = {
  colourCycleA: 0x133e,
  colourCycleB: 0x1340,
  textPalette: 0x1346,
  textCursorShown: 0x1352,
};

test('Matrix presentation words retain object, byte and projection aliases', () => {
  const mem = blankMemory(),
    state = matrixPresentationState(mem.wram),
    objects = objectTable(mem.wram);
  assert.equal(matrixPresentationState(mem.wram), state);
  for (const [name, at] of Object.entries(fields)) {
    mem.write16(at - 1, 0xabcd);
    mem.write16(at + 1, 0x1234);
    assert.equal(state[name], 0x34ab);
    state[name] = 0x1fedc;
    assert.equal(mem.read16(at), 0xfedc);
    assert.equal(toWram(mem)[at], 0xdc);
    const field = Object.keys(OBJECT_FIELDS).find(
      (key) => at >= OBJECT_FIELDS[key] && at < OBJECT_FIELDS[key] + 88,
    );
    objects[field][(at - OBJECT_FIELDS[field]) / 2] = 0x5678;
    assert.equal(state[name], 0x5678);
  }
  assert.equal('colourCycleA' in matrixSceneState(mem), false);
  assert.equal('textPalette' in matrixTextWindowState(mem), false);
});

test('Matrix text reset and palette selection share the presentation words', () => {
  const mem = blankMemory(),
    state = matrixPresentationState(mem.wram);
  for (const name of Object.keys(fields)) state[name] = 0xffff;
  resetTextWindow({ mem });
  assert.deepEqual(Object.fromEntries(Object.keys(fields).map((name) => [name, state[name]])), {
    colourCycleA: 0,
    colourCycleB: 0,
    textPalette: 0,
    textCursorShown: 2,
  });
  selectMatrixTextPalette(mem, 2);
  assert.equal(state.textPalette, 0x800);
  mem.write16(0x1345, 0x1200);
  assert.equal(state.textPalette, 0x812);
});
