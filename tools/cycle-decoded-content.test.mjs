import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { editedCartridge } from './edited-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteCycleRecord, paletteCycle } from '../src/content/scenes.mjs';
import { paletteCycleSource } from '../src/platform/frame-uploads.mjs';
import { paletteRange } from '../src/content/palette-records.mjs';
import { cycleRecords } from '../src/content/cycle-records.mjs';

test('all palette cycle metadata and colour arrays match with address reads disabled', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  let matches = 0;
  for (let palette = 0; palette < 256; palette++) {
    const index = paletteCycleRecord(mem, palette | 0x1200),
      word = paletteCycleRecord(raw, palette | 0x1200);
    assert.equal(index === undefined, word === undefined);
    if (index === undefined) continue;
    matches++;
    assert.ok(index >= 1 && index <= cycleRecords(mem).records.length);
    assert.equal(paletteCycle(mem, index), cycleRecords(mem).records[index - 1]);
    // The colours field is a position in the loaded colours; it names the record's colour
    // words in the cycle bank.
    const { colours, ...fields } = paletteCycle(mem, index),
      original = paletteCycle(raw, word);
    assert.deepEqual(fields, {
      direction: original.direction,
      bytes: original.bytes,
      step: original.step,
      count: original.count,
    });
    assert.equal(paletteCycleSource(mem, colours), paletteCycleSource(raw, original.colours));
  }
  assert.ok(matches > 0);
  // A position past the loaded colours names no source.
  const last = cycleRecords(mem).colours.at(-1);
  assert.throws(
    () => paletteCycleSource(mem, last.position + 2 * last.values.length),
    (stop) => stop.reason === 'palette_cycle_step_open',
  );
  for (const range of cycleRecords(mem).colours)
    for (let at = range.token; at < range.end; at += 2)
      assert.equal(paletteRange(mem, at).values[(at - range.token) / 2], raw.read16(at));
});

test('validated palette cycle edits preserve first-match lookup after cloning', async () => {
  let palette;
  const edited = await editedCartridge({
    'vm-palette-cycles.json': ({ cycles }) => {
      cycles[0].speed = '1234';
      cycles[1].palette = cycles[0].palette;
      palette = parseInt(cycles[0].palette, 16);
    },
  });
  const gameContent = structuredClone(edited.gameContent);
  assert.equal('cycleRows' in gameContent, false);
  assert.equal('cycleLayout' in gameContent, false);
  const mem = {
    gameContent,
    read8: () => {
      throw new Error('address read');
    },
  };
  assert.equal(paletteCycle(mem, 1).step, 0x1234);
  assert.equal(paletteCycleRecord(mem, palette), 1);
  for (const range of gameContent.cycleRecords.colours)
    assert.equal(paletteRange(mem, range.token), range);
});
