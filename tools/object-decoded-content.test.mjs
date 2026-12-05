import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectRecords, sceneDefinition } from '../src/content/object-records.mjs';
import { sceneObjectDefinition } from '../src/content/scenes.mjs';

test('all scene object positions, parts and signed collision boxes match without address reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  objectRecords(mem).forEach((record, type) => {
    assert.equal(sceneObjectDefinition(mem, type * 2), sceneObjectDefinition(raw, type * 2));
    assert.equal(
      sceneObjectDefinition(mem, (type * 2) | 0xc000),
      sceneObjectDefinition(raw, (type * 2) | 0xc000),
    );
    assert.equal(sceneDefinition(mem, record.token), record);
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

test('object header edits and signed offsets remain loaded values; malformed starts have no record', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    index = gameContent.objectRows.findIndex((row) => row.boxes.length),
    row = gameContent.objectRows[index];
  row.offset = '1234';
  row.boxes[0].x = -7;
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    token = gameContent.objectLayout[index],
    record = sceneDefinition(mem, token);
  assert.equal(record.positions[0], 0x1234);
  assert.equal(record.boxes[0].x, -7);
  assert.equal(sceneDefinition(mem, token + 1), undefined);
  assert.throws(() => sceneObjectDefinition(mem, 1), /address read/);
});
