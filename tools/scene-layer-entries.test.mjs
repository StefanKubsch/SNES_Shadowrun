import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scenePaletteBits,
  selectSceneLayer,
  writeSceneLayerStack,
  readSceneCellStack,
} from '../src/platform/scene-layer-entries.mjs';

test('occupied cells decode stack length, flips and palette without clearing unflipped scratch', () => {
  for (const flip of [0, 0x4000, 0x8000, 0xc000])
    for (const second of [0, 0x4000, 0x1234])
      for (const third of [0, 0x8000, 0x5678]) {
        const state = { draw: {}, scratch: 0xbeef },
          reads = [],
          tiles = {
            entry(offset) {
              reads.push(offset);
              return { first: 0xabcd, second, third };
            },
          };
        const count = readSceneCellStack(state, tiles, 0x23ff | flip);
        assert.ok(reads.every((offset) => offset === 0x7fe));
        assert.equal(count, !second ? 1 : !third ? 2 : 3);
        assert.equal(tiles.first, 0xabcd ^ flip);
        assert.equal(tiles.second, second ? second ^ flip : 0);
        assert.equal(tiles.third, second && third ? third ^ flip : 0);
        assert.equal(state.draw.tilePalette, 0);
        assert.equal(state.scratch, flip || 0xbeef);
      }
});

test('occupied cell decoding reads third after writing first and keeps palette slots', () => {
  for (let palette = 0; palette < 8; palette++) {
    const state = { draw: {}, scratch: 0 },
      entry = { first: 1, second: 2, third: 3 },
      tiles = {
        entry: () => entry,
        set first(value) {
          assert.equal(value, 1);
          entry.third = 9;
        },
      };
    assert.equal(readSceneCellStack(state, tiles, 0x2001 | (palette << 10)), 3);
    assert.equal(tiles.third, 9);
    assert.equal(state.draw.tilePalette, palette << 10);
  }
});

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
