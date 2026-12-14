import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scenePaletteBits,
  selectSceneLayer,
  writeSceneLayerStack,
} from '../src/platform/scene-layer-entries.mjs';

test('scene palette encoding retains every slot word, including its high byte', () => {
  for (let slot = 0; slot <= 0xffff; slot++) {
    const swapped = ((slot & 0xff) << 8) | (slot >>> 8);
    assert.equal(scenePaletteBits(slot), swapped << 2);
  }
});

test('scene layer selection and stack writes retain shared word order', () => {
  const events = [];
  const state = {
    selectLayer: (name) => events.push(['layer', name]),
    draw: {
      set layerBits(value) {
        events.push(['priority', value]);
      },
    },
  };
  selectSceneLayer(state, 'low');
  selectSceneLayer(state, 'high');
  assert.deepEqual(events, [
    ['layer', 'low'],
    ['priority', 0],
    ['layer', 'high'],
    ['priority', 0x2000],
  ]);
  const layer = { write: (offset, value) => events.push([offset, value & 0xffff]) };
  for (const flip of [0, 0x4000, 0x8000, 0xc000])
    for (let palette = 0; palette < 8; palette++)
      for (const priority of [0, 0x2000]) {
        writeSceneLayerStack(layer, 6, 0x3ff | flip, scenePaletteBits(palette), priority);
        assert.deepEqual(events.at(-1), [6, 0x3ff | flip | (palette << 10) | priority]);
      }
});
