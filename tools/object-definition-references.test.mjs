import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { sceneObjectDefinition, DEFINITION_OBJECT_BANK } from '../src/content/scenes.mjs';
import { definitionAddress, sceneDefinition } from '../src/content/object-records.mjs';
import { OBJECT_TABLE } from '../src/data/object-types.mjs';

// Doubled object words carry the type in bits 1 to 13 (TYPE_INDEX_MASK in scenes.mjs).
const TYPE_OFFSETS = 0x4000;
const cursor = (offset) => ({ bank: DEFINITION_OBJECT_BANK, offset });
// The original definition word of a type offset: the object table entry.
const tableWord = (mem, offset) => mem.read16(OBJECT_TABLE + offset);

test('every object type publishes its record index and decodes to the original table word', () => {
  const mem = cartridgeMemory(),
    records = cartridge.gameContent.objectRecords;
  for (let type = 0; type < records.length; type++) {
    const reference = sceneObjectDefinition(mem, type << 1);
    assert.equal(reference, type + 1);
    assert.equal(sceneDefinition(mem, reference), records[type]);
    assert.equal(definitionAddress(mem, cursor(reference)), records[type].token);
    assert.equal(definitionAddress(mem, cursor(reference)) & 0xffff, tableWord(mem, type << 1));
  }
});

test('words past the table and odd offsets keep one meaning and decode to their word', () => {
  const mem = cartridgeMemory(),
    records = cartridge.gameContent.objectRecords;
  let checked = 0;
  for (let offset = 1; offset < TYPE_OFFSETS; offset++) {
    if (offset % 2 === 0 && offset / 2 < records.length) continue;
    let word;
    try {
      word = tableWord(mem, offset);
    } catch {
      // A byte absent from the package faults the same way in both forms.
      assert.throws(() => sceneObjectDefinition(mem, offset), /rom_byte_absent/);
      continue;
    }
    const reference = sceneObjectDefinition(mem, offset),
      record = sceneDefinition(mem, reference);
    // Only a word that names a record start reads as that record.
    assert.equal(
      record?.token ?? null,
      records.find((r) => (r.token & 0xffff) === word)?.token ?? null,
    );
    assert.equal(definitionAddress(mem, cursor(reference)) & 0xffff, word);
    checked++;
  }
  assert.ok(checked > 0);
});
