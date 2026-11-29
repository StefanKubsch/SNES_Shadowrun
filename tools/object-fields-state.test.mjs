import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import {
  recordFirstByte,
  recordFlags,
  recordCount,
  recordProperty,
  setRecordCount,
  resetRecordProperty,
} from '../src/game/object-fields.mjs';
import { OBJECT_FIELD_RULES } from '../src/state/object-records.mjs';
for (const detached of [false, true])
  test(`script object records retain zero reads, skipped writes and captured record carry (${detached})`, () => {
    const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) {
      detachObjectStorage(mem.wram);
      detachSceneRoom(mem.wram);
    }
    setObjectWord(mem, 'record', 0, 0);
    mem.write16Bank0(0, 0xabcd);
    mem.write8(2, 0x56);
    assert.equal(recordFirstByte(mem, 0), 0xcd);
    assert.equal(recordFlags(mem, 0), 0xab);
    assert.equal(recordCount(mem, 0), 0x56);
    setRecordCount(mem, 0, 3, () => assert.fail('zero record must skip the guard'));
    assert.equal(mem.read8(2), 0x56);
    setObjectWord(mem, 'record', 0, 0xffff);
    mem.write8(0x7f0000, 0x34);
    setRecordCount(mem, 0, 0x123, (record, count) => {
      assert.equal(record, 0xffff);
      assert.equal(count, 0x23);
      setObjectWord(mem, 'record', 0, 0x200);
      return 0x1ff;
    });
    assert.equal(mem.read8(0x7f0001), 255);
    assert.equal(objectWord(mem, 'record', 0), 0x200);
    assert.equal(mem.read8(0x7f0000), 0x34);
    assert.equal(mem.read8(0x7e0202), 0);
    setObjectWord(mem, 'record', 0, 0xffff);
    resetRecordProperty(mem, 0);
    assert.equal(recordProperty(mem, 0), OBJECT_FIELD_RULES.propertyReset);
    assert.equal(mem.read16(0x7f0002), OBJECT_FIELD_RULES.propertyReset);
  });
