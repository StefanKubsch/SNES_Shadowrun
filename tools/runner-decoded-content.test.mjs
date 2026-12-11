import test from 'node:test';
import { textId } from '../src/content/texts.mjs';
import assert from 'node:assert/strict';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { cartridge, readAsset } from './cartridge-harness.mjs';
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
import { readRunners } from './read-dialogs.mjs';

const memory = (decoded) => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  // The reference decodes the runner rows from the image with the original reader.
  mem.gameContent = decoded
    ? structuredClone(cartridge.gameContent)
    : {
        runnerRows: readRunners((at) => mem.read8(at)).map((row) => {
          const stats = row.stats,
            rename = (fields) =>
              Object.fromEntries(
                Object.entries(fields).map(([name, value]) => [
                  name.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
                  value,
                ]),
              );
          const name = parseInt(row.name.slice(3), 16) & 0x7fff;
          return {
            ...row,
            object: parseInt(row.object, 16),
            record: parseInt(row.record.replace(':', ''), 16),
            name: name | (row.name.startsWith('9E') ? 0x8000 : 0),
            stats: stats && {
              body: stats.body,
              magic: stats.magic,
              strength: stats.strength,
              unidentifiedAttribute: stats.byte3,
              charisma: stats.charisma,
              maxHealth: stats.count_max,
              skills: rename(stats.skills),
              spells: rename(stats.spells),
            },
            armour: { ...row.armour, object: parseInt(row.armour.object, 16) },
            weapon: {
              ...row.weapon,
              object: parseInt(row.weapon.object, 16),
              range: row.weapon.range & 0xff,
            },
          };
        }),
      };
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
  assert.strictEqual(runnerContent(mem), mem.gameContent.runnerRows);
  for (let index = 0; index < rows.length; index++) {
    const number = rows[index].object;
    assert.deepEqual(runnerMetadata(mem, index), runnerMetadata(raw, index));
    assert.deepEqual(defaultEquipment(mem, index), defaultEquipment(raw, index));
    assert.equal(runnerObjectNumber(mem, index), runnerObjectNumber(raw, index));
    // Step 478: glove names are text references to the original ids.
    assert.equal(textId(mem, runnerNameForObject(mem, number)), runnerNameForObject(raw, number));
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

test('validated runner edits publish numeric references and normalized equipment before cloning', async () => {
  const loaded = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-runners.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    const row = asset.runners[1];
    row.object = '0000';
    row.name = '9E:8000';
    row.weapon.range = -128;
    row.armour.object = 'FFFF';
    row.stats.skills.unarmed_combat = 0;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const mem = {
    gameContent: structuredClone(loaded.gameContent),
    read8() {
      assert.fail('image read');
    },
  };
  const row = runnerContent(mem)[1];
  assert.equal(row.object, 0);
  assert.equal(row.name, 0x8000);
  assert.equal(row.weapon.range, 0x80);
  assert.equal(row.armour.object, 0xffff);
  assert.equal(row.stats.skills.unarmedCombat, 0);
  assert.equal(textId(mem, runnerNameForObject(mem, 0)), 0x8000);
  assert.strictEqual(runnerMetadata(mem, 1), row);
});
