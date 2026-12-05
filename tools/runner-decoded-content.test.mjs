import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  runnerContent,
  runnerMetadata,
  defaultEquipment,
  runnerNameForObject,
} from '../src/content/runners.mjs';
import {
  runnerObjectNumber,
  findRunnerRecordIndex,
  runnerRecordCursor,
  runnerRecordAt,
} from '../src/content/runner-records.mjs';
import { weaponOwner } from '../src/content/weapon-owners.mjs';
import { runnerState } from '../src/state/runners.mjs';

const memory = (decoded) => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  if (decoded) mem.gameContent = structuredClone(cartridge.gameContent);
  return mem;
};
test('all runner metadata, equipment, searches and record bytes read decoded content', () => {
  const raw = memory(false),
    mem = memory(true),
    rows = runnerContent(raw);
  mem.read8 = mem.read16 = () => {
    throw Error('address read');
  };
  assert.deepEqual(runnerContent(mem), rows);
  for (let index = 0; index < rows.length; index++) {
    const number = rows[index].object;
    assert.deepEqual(runnerMetadata(mem, index), runnerMetadata(raw, index));
    assert.deepEqual(defaultEquipment(mem, index), defaultEquipment(raw, index));
    assert.equal(runnerObjectNumber(mem, index), runnerObjectNumber(raw, index));
    assert.equal(runnerNameForObject(mem, number), runnerNameForObject(raw, number));
    for (const caller of [false, true]) {
      assert.equal(
        findRunnerRecordIndex(mem, number, caller),
        findRunnerRecordIndex(raw, number, caller),
      );
      for (const offset of [0, 5, 17, 0xffff])
        assert.equal(
          runnerRecordCursor(mem, index, offset, caller),
          runnerRecordCursor(raw, index, offset, caller),
        );
    }
    const owner = weaponOwner(mem, number),
      expected = weaponOwner(raw, number);
    for (const field of ['index', 'pointer', 'bank', 'closeBonus', 'unarmedBonus', 'rangedBonus'])
      assert.equal(owner[field], expected[field], `runner ${index}, ${field}`);
    const start = runnerRecordCursor(mem, index);
    for (let offset = 0; offset < 18; offset++)
      assert.equal(runnerRecordAt(mem, start + offset), runnerRecordAt(raw, start + offset));
  }
  // Captured weapon and record references still see subsequent changes to Jake.
  const owner = weaponOwner(mem, rows[0].object);
  runnerState(mem, 0).stats.skills.unarmedCombat = 7;
  assert.equal(owner.unarmedBonus, 7);
  assert.equal(runnerRecordAt(mem, runnerRecordCursor(mem, 0, 7)), 7);
});

test('missing runners and the extra equipment row keep their existing byte boundaries', () => {
  const raw = memory(false),
    mem = memory(true);
  assert.deepEqual(defaultEquipment(mem, 13), defaultEquipment(raw, 13));
  assert.equal(findRunnerRecordIndex(mem, 0xffff), findRunnerRecordIndex(raw, 0xffff));
  const outcome = (query, target) => {
    try {
      return query(target);
    } catch (error) {
      return { reason: error.reason, address: error.address };
    }
  };
  for (const query of [(m) => runnerNameForObject(m, 0xffff), (m) => runnerRecordCursor(m, 0x7fff)])
    assert.deepEqual(outcome(query, mem), outcome(query, raw));
});
