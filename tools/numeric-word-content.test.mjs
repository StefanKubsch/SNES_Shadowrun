import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';
import { colourRampLevel } from '../src/platform/colour-ramp.mjs';
import { formationSpacing } from '../src/content/formation.mjs';
import { tableWord } from '../src/data/named-tables.mjs';

test('all decoded word tables match original words with address reads disabled', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = { gameContent: cartridge.gameContent, read16: () => assert.fail('image word read') };
  for (const table of LOOKUP_TABLES.filter((t) =>
    [2, 4, 's2', 'hex', 'text', 'pointer'].includes(t.size),
  ))
    for (let offset = 0; offset < table.length; offset += 2)
      assert.equal(
        tableWord(mem, table.name, offset),
        tableWord(raw, table.name, offset),
        table.name,
      );
});

test('word queries preserve the raw call width and long carry at exceptional offsets', () => {
  const reads = [],
    mem = { gameContent: cartridge.gameContent, read16: (at) => (reads.push(at), 1234) };
  for (const offset of [-1, 1, 16, 65535, 0xfffffff]) {
    assert.equal(tableWord(mem, 'shot_spread_x', offset), 1234);
    assert.equal(reads.at(-1), (0x808a23 + offset) & 0xffffff);
  }
  assert.equal(reads.length, 5);
});

test('combat word edits keep signed offsets, zero kinds and independent catalogues', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    mem = { gameContent, read16: () => assert.fail('image read') };
  gameContent.tables.find((t) => t.name === 'shot_spread_x').values[0] = -7;
  gameContent.tables.find((t) => t.name === 'shot_kinds').values[0] = 0;
  gameContent.tables.find((t) => t.name === 'hit_offsets').values[0] = -1;
  assert.equal(tableWord(mem, 'shot_spread_x', 0), 0xfff9);
  assert.equal(tableWord(mem, 'shot_kinds', 0), 0);
  assert.equal(tableWord(mem, 'hit_offsets', 0), 0xffff);
  assert.notEqual(tableWord({ gameContent: cartridge.gameContent }, 'shot_spread_x', 0), 0xfff9);
});

test('UI byte phases and wrapped formation indices preserve their distinct content boundaries', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    mem = { gameContent, read8: () => assert.fail('image byte read'), read16: () => 10 };
  gameContent.tables.find((t) => t.name === 'color_ramp').values.fill(12);
  for (let phase = 0; phase < 512; phase++) assert.equal(colourRampLevel(mem, phase), 12);
  gameContent.tables.find((t) => t.name === 'formation_slot_offsets').values[0] = 4;
  assert.equal(formationSpacing(mem, 0), 2);
  assert.equal(formationSpacing(mem, 0x8000), 5); // Wrapped exceptional members keep raw words.
});
