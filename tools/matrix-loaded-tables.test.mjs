import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { LOOKUP_TABLES, MATRIX_ANIMATIONS } from '../src/data/tables.mjs';
import { tableAt } from '../src/content/table-value.mjs';
import { matrixAnimation } from '../src/matrix/matrix-tables.mjs';

function compare(loaded) {
  const content = structuredClone(loaded.gameContent),
    raw = new VmMemory(loaded.rom, undefined, null);
  for (const table of Object.values(content.matrixTables)) {
    const source = LOOKUP_TABLES.find((row) => row.name === table.name);
    const address = source?.address ?? MATRIX_ANIMATIONS;
    const width = source?.size === 1 ? 1 : 2;
    assert.equal(table.values, content.tableRecords.get(table.name));
    for (let index = 0; index < table.values.length; index++) {
      const at = address + index * width;
      const expected = raw.read8(at) | (width === 1 ? 0 : raw.read8(at + 1) << 8);
      assert.equal(tableAt(table, index), expected, `${table.name}, ${index}`);
    }
    for (const index of [-1, 0.5, table.values.length])
      assert.throws(() => tableAt(table, index), {
        taskBoundary: true,
        reason: 'matrix_table_index_frontier',
        table: table.name,
        index,
      });
  }
  for (let step = 0; step < content.matrixTables.animation.values.length * 2; step += 2) {
    assert.equal(
      matrixAnimation(content.matrixTables, MATRIX_ANIMATIONS & 0xffff, step),
      raw.read16(MATRIX_ANIMATIONS + step),
    );
    assert.equal(
      matrixAnimation(content.matrixTables, (MATRIX_ANIMATIONS & 0xffff) - 2, step + 2),
      raw.read16(MATRIX_ANIMATIONS + step),
    );
  }
  return content;
}

test('all worker Matrix tables and animation words match the independent byte view', () => {
  compare(cartridge);
});

test('table and animation asset edits reach shared worker records during loading', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'matrix_damage').values[0] = 7;
    asset.animations[0].pictures[0] = '1234';
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const content = compare(loaded);
  assert.equal(tableAt(content.matrixTables.damage, 0), 7);
  assert.equal(matrixAnimation(content.matrixTables, MATRIX_ANIMATIONS & 0xffff, 0), 0x1234);
});
