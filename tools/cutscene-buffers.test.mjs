import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory } from './state-storage-contract.mjs';
import { sceneMaps } from '../src/platform/scene-map-buffers.mjs';
import { cutsceneCredits } from '../src/state/cutscene.mjs';
import { cutsceneBuffer } from '../src/platform/cutscene-buffers.mjs';
import { setFarScrollEntry, setTextLine } from '../src/platform/cutscene-programs.mjs';
import { writeCutsceneTextCharacter } from '../src/platform/cutscene-layers.mjs';
import { toWram, restoreWram } from './to-wram.mjs';

test('cutscene programs and picture maps share live geometry, including offsets past the high layer', () => {
  const mem = blankMemory(),
    maps = sceneMaps(mem.wram);
  setFarScrollEntry(mem, 0, 0x45, 0x1234);
  assert.equal(cutsceneBuffer(mem, 'picture').word(0), 0x3445);
  assert.equal(maps.layerHigh[0], 0x3445);
  assert.equal(maps.layerHigh[1], 0x12);
  setTextLine(mem, 0, true);
  assert.equal(maps.layerHigh[0x1802 / 2], 0x1701);
  cutsceneBuffer(mem, 'lineScroll').setWord(0x3000, 0xabcd);
  assert.equal(maps.layerLow[0], 0xabcd);
  assert.equal(mem.wram[0x46a8], 0);
  const target = blankMemory();
  restoreWram(target, toWram(mem));
  assert.equal(cutsceneBuffer(target, 'picture').word(0), 0x3445);
  assert.equal(cutsceneBuffer(target, 'lineScroll').word(0x3000), 0xabcd);
});

test('credits glyph lookup wraps its index and replaces only the destination low byte', () => {
  const mem = blankMemory(),
    chars = cutsceneBuffer(mem, 'characterMap'),
    map = cutsceneBuffer(mem, 'textMap');
  chars.setByte(0, 0x56);
  chars.setByte(0xfe, 0x78);
  map.setWord(3, 0xabcd);
  writeCutsceneTextCharacter(mem, 3, 0xa0);
  assert.equal(map.word(3), 0xab56);
  writeCutsceneTextCharacter(mem, 3, 0x1f);
  assert.equal(map.word(3), 0xab78);
  mem.write8(0x7effff, 0x34);
  mem.write8(0x7f0000, 0x12);
  assert.equal(cutsceneCredits(mem).word(0x9d57), 0x1234);
});
