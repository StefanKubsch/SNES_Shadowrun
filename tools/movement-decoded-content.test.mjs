import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tableEntries } from '../src/data/named-tables.mjs';
import { readNumericTables } from './read-tables.mjs';
import { formationSpacing } from '../src/content/formation.mjs';
import { selectionStep } from '../src/content/room-facing.mjs';
import { padDirection, playerWalkStep, targetWalkStep } from '../src/content/movement.mjs';

const decoded = () => ({
  rom: cartridge.rom,
  gameContent: structuredClone(cartridge.gameContent),
  read8() {
    throw Error('address read');
  },
  read16() {
    throw Error('word boundary');
  },
});
test('all named numeric tables and movement directions match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = decoded();
  const tables = readNumericTables((address) => raw.read8(address));
  raw.gameContent = { tables };
  for (const table of mem.gameContent.tables)
    assert.deepEqual(
      tableEntries(mem, table.name),
      tables.find((entry) => entry.name === table.name).values,
      table.name,
    );
  for (let index = 0; index < 16; index++)
    assert.equal(padDirection(mem, index), padDirection(raw, index));
  for (let direction = 0; direction < 9; direction++)
    for (const axis of ['x', 'y'])
      assert.equal(
        playerWalkStep(mem, direction * 2, axis),
        playerWalkStep(raw, direction * 2, axis),
      );
  for (let direction = 0; direction < 8; direction++) {
    for (const alternate of [false, true])
      assert.deepEqual(
        targetWalkStep(mem, direction, alternate),
        targetWalkStep(raw, direction, alternate),
      );
    const actual = selectionStep(mem, direction),
      expected = selectionStep(raw, direction);
    assert.equal(actual.x, expected.x);
    assert.equal(actual.y, expected.y);
  }
  for (let member = 0; member < 4; member++)
    assert.equal(formationSpacing(mem, member), formationSpacing(raw, member));
  assert.throws(() => playerWalkStep(mem, 1, 'x'), /word boundary/);
  assert.throws(() => formationSpacing(mem, 0xffff), /word boundary/);
});

test('table queries separate decoded sources sharing one image and retain font overrides', () => {
  const first = decoded(),
    second = decoded();
  second.gameContent.tables.find((table) => table.name === 'walk_step_x').values[0] = 0xfff9;
  const query = (mem) => tableEntries(mem, 'walk_step_x');
  assert.notDeepEqual(query(first), query(second));
  assert.equal(playerWalkStep(second, 0, 'x'), 0xfff9);
  const original = tableEntries(first, 'glyph_widths');
  first.languageData = { glyphs: { 65: { code: 65, width: 3 } } };
  assert.equal(tableEntries(first, 'glyph_widths')[65], 3);
  first.languageData = null;
  assert.deepEqual(tableEntries(first, 'glyph_widths'), original);
});

test('whole table queries require loaded records before reading image bytes', () => {
  for (const gameContent of [undefined, { tables: [] }])
    assert.throws(
      () =>
        tableEntries({ gameContent, read8: () => assert.fail('image fallback') }, 'random_bytes'),
      /loaded_table_required:random_bytes/,
    );
});

test('table validation publishes shared unsigned values before worker cloning', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'walk_step_x').values[0] = -7;
    asset.tables.find((row) => row.name === 'text_numbers').values[0] = '9E:8002';
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(loaded.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    raw = new VmMemory(loaded.rom, undefined, null),
    reference = readNumericTables((at) => raw.read8(at));
  for (const row of gameContent.tables) {
    assert.equal(gameContent.tableRecords.get(row.name), row.values);
    assert.equal(tableEntries(mem, row.name), row.values);
    assert.deepEqual(row.values, reference.find((entry) => entry.name === row.name).values);
    assert.ok(row.values.every(Number.isInteger));
  }
  assert.equal(playerWalkStep(mem, 0, 'x'), 0xfff9);
  assert.equal(tableEntries(mem, 'text_numbers')[0], 0x8002);
});
