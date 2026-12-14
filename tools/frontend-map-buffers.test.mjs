import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory } from './state-storage-contract.mjs';
import { sceneMaps } from '../src/platform/scene-map-buffers.mjs';
import {
  frontendBufferAddress,
  frontendBufferWord,
  setFrontendBufferWord,
  prioritizeIntroMap,
  clearPrologueMap,
} from '../src/platform/frontend-map-buffers.mjs';
import { narrowIntroWindow } from '../src/platform/scene-window.mjs';
import { toWram, restoreWram } from './to-wram.mjs';

test('intro map priority and prologue clearing preserve both shared layer boundaries', () => {
  const mem = blankMemory(),
    maps = sceneMaps(mem.wram);
  maps.layerLow.fill(0x5234);
  maps.layerHigh.fill(0xabcd);
  prioritizeIntroMap(mem.wram);
  assert.ok(maps.layerLow.subarray(0, 0x400).every((v) => v === 0x7234));
  assert.ok(maps.layerLow.subarray(0x400).every((v) => v === 0x5234));
  clearPrologueMap(mem.wram);
  assert.ok(maps.layerHigh.subarray(0x400, 0x800).every((v) => v === 0));
  assert.equal(maps.layerHigh[0x3ff], 0xabcd);
  assert.equal(maps.layerHigh[0x800], 0xabcd);
  assert.equal(frontendBufferAddress('introWindow'), 0x7e8ea8);
  assert.equal(frontendBufferAddress('introMap'), 0x7e76a8);
  assert.equal(frontendBufferAddress('prologueMap'), 0x7e4ea8);
  assert.equal(mem.wram[0x76a8], 0);
  const target = blankMemory();
  restoreWram(target, toWram(mem));
  assert.equal(frontendBufferWord(target.wram, 'introMap', 0x7fe), 0x7234);
});

test('intro window narrowing preserves edge bytes and a boundary word retains its written prefix', () => {
  const mem = blankMemory(),
    maps = sceneMaps(mem.wram);
  maps.layerLow.fill(0xabcd);
  const first = 0x1800 / 2;
  maps.layerLow[first] = 0xab02;
  narrowIntroWindow(mem.wram);
  assert.equal(maps.layerLow[first], 0xab01);
  assert.equal(maps.layerLow[first + 1], 0xaccd);
  assert.equal(maps.layerLow[first + 3], 0xabac);
  assert.equal(maps.layerLow[first + 2], 0xabcd);
  assert.throws(() => setFrontendBufferWord(mem.wram, 'introMap', 0x2fff, 0x1234), {
    reason: 'state_index_open',
  });
  assert.equal(maps.layerLow.at(-1), 0x34cd);
});
