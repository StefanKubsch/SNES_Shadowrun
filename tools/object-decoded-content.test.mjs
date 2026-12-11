import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectRecords, sceneDefinition } from '../src/content/object-records.mjs';
import { sceneObjectDefinition } from '../src/content/scenes.mjs';

test('all scene object positions, parts and signed collision boxes match without address reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  objectRecords(mem).forEach((record, type) => {
    // The loaded side publishes the record index; the raw side the table word.
    assert.equal(sceneObjectDefinition(mem, type * 2), type + 1);
    assert.equal(sceneObjectDefinition(mem, (type * 2) | 0xc000), type + 1);
    assert.equal(sceneObjectDefinition(raw, type * 2), record.token & 0xffff);
    assert.equal(sceneDefinition(mem, type + 1), record);
    assert.deepEqual(
      record.positions,
      [1, 3, 5].map((n) => raw.read16(record.token + n)),
    );
    assert.equal(record.parts.length, raw.read8(record.token));
    assert.equal(record.boxes.length, raw.read8(record.token + 7));
    record.parts.forEach((part, n) => {
      const at = record.token + 8 + n * 5,
        word = raw.read16(at);
      assert.deepEqual(part, {
        graphic: word & 0x7fff,
        flip: !!(word & 0x8000),
        column: raw.read8(at + 2),
        row: raw.read8(at + 3),
        depth: raw.read8(at + 4),
      });
    });
    record.boxes.forEach((box, n) => {
      const at = record.token + 8 + record.parts.length * 5 + n * 6;
      ['x', 'y', 'z'].forEach((axis, a) => {
        assert.equal(box[axis], (raw.read8(at + a * 2) ^ 128) - 128);
        assert.equal(box[axis + '_size'], raw.read8(at + a * 2 + 1));
      });
    });
  });
});

test('validated object edits survive cloning; malformed starts have no record', async () => {
  const edited = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-objects.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    const row = asset.types.find((row) => row.boxes.length);
    row.offset = '1234';
    row.boxes[0].x = -7;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(edited.gameContent),
    index = gameContent.objectRecords.findIndex((row) => row.boxes.length);
  assert.equal('objectRows' in gameContent, false);
  assert.equal('objectLayout' in gameContent, false);
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    record = sceneDefinition(mem, index + 1);
  assert.equal(record.positions[0], 0x1234);
  assert.equal(record, gameContent.objectRecords[index]);
  assert.equal(record.boxes[0].x, -7);
  assert.equal(sceneDefinition(mem, 0), undefined);
  assert.equal(sceneDefinition(mem, gameContent.objectRecords.length + 1), undefined);
  assert.throws(() => sceneObjectDefinition(mem, 1), /address read/);
});
