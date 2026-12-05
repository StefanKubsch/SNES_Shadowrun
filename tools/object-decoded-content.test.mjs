import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectRecords } from '../src/content/object-records.mjs';
import {
  objectDefinitionByte,
  sceneObjectDefinition,
  sceneCursorWord,
} from '../src/content/scenes.mjs';

test('all scene object headers, parts and collision boxes match without address reads', () => {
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
    for (let at = record.token; at < record.end; at++) {
      assert.equal(objectDefinitionByte(mem, at, 0), raw.read8(at));
      if (at + 1 < record.end) assert.equal(sceneCursorWord(mem, at, 0), raw.read16(at));
    }
  });
});

test('object header edits and signed collision offsets come from the decoded source', () => {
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
    token = gameContent.objectLayout[index];
  assert.equal(sceneCursorWord(mem, token, 1), 0x1234);
  assert.equal(objectDefinitionByte(mem, token, 8 + row.parts.length * 5), 249);
  assert.throws(() => sceneObjectDefinition(mem, 1), /address read/);
});
