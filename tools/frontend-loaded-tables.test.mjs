import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { tableAt } from '../src/content/table-value.mjs';
import { compareTableGroups } from './loaded-table-harness.mjs';

test('all frontend tables retain values, index diagnostics and shared worker arrays', () => {
  compareTableGroups(cartridge, 'frontendTables');
});

test('edited title and menu tables reach consumers before the first query', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'frontend_menu_fade_masks').values[0] = '1234';
    asset.tables.find((row) => row.name === 'frontend_sprites').values[0] = 37;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const content = compareTableGroups(loaded, 'frontendTables');
  assert.equal(tableAt(content.frontendTables.title.fadeMasks, 0), 0x1234);
  assert.equal(tableAt(content.frontendTables.menu.objects, 0), 37);
  content.tableRecords.get('frontend_sprites')[0] = 0;
  assert.equal(tableAt(content.frontendTables.menu.objects, 0), 0);
  assert.notEqual(tableAt(cartridge.gameContent.frontendTables.menu.objects, 0), 37);
});
