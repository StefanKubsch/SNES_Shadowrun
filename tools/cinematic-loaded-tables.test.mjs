import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { tableAt } from '../src/content/table-value.mjs';
import { compareTableGroups } from './loaded-table-harness.mjs';

test('all intro and cutscene views share exact worker values and frontier diagnostics', () => {
  compareTableGroups(cartridge, 'cinematicTables');
});
test('intro and cutscene edits reach shared records before animation starts', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'intro_sprite_columns').values[0] = 3;
    asset.tables.find((row) => row.name === 'scene_targets').values[0] = 513;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const content = compareTableGroups(loaded, 'cinematicTables');
  assert.equal(tableAt(content.cinematicTables.intro.columns, 0), 3);
  assert.equal(tableAt(content.cinematicTables.cutscene.targets, 0), 513);
  content.tableRecords.get('intro_sprite_columns')[0] = 0;
  assert.equal(tableAt(content.cinematicTables.intro.columns, 0), 0);
  assert.notEqual(tableAt(cartridge.gameContent.cinematicTables.cutscene.targets, 0), 513);
});
