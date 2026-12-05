import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteCycleRecord, paletteCycle } from '../src/content/scenes.mjs';
import { paletteRange } from '../src/content/palette-records.mjs';
import { cycleRecords } from '../src/content/cycle-records.mjs';

test('all palette cycle metadata and colour arrays match with address reads disabled', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  for (let palette = 0; palette < 256; palette++)
    assert.equal(
      paletteCycleRecord(mem, palette | 0x1200),
      paletteCycleRecord(raw, palette | 0x1200),
    );
  for (const { token } of cycleRecords(mem).entries)
    assert.deepEqual(paletteCycle(mem, token), paletteCycle(raw, token));
  for (const range of cycleRecords(mem).colours)
    for (let at = range.token; at < range.end; at += 2)
      assert.equal(paletteRange(mem, at).values[(at - range.token) / 2], raw.read16(at));
});

test('palette cycle edits select decoded fields and preserve first-match lookup', () => {
  const gameContent = structuredClone(cartridge.gameContent);
  gameContent.cycleRows[0].speed = '1234';
  gameContent.cycleRows[1].palette = gameContent.cycleRows[0].palette;
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    token = gameContent.cycleLayout[0] & 0xffff;
  assert.equal(paletteCycle(mem, token).step, 0x1234);
  assert.equal(paletteCycleRecord(mem, parseInt(gameContent.cycleRows[0].palette, 16)), token);
});
