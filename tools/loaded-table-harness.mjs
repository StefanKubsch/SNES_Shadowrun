// Independent byte comparisons for cloneable, shared subsystem table views.
import assert from 'node:assert/strict';
import { VmMemory } from '../src/vm/memory.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';
import { BYTE_BITS, LONG_BYTES } from '../src/constants/bits.mjs';
const DOUBLE_WORD_BYTES = 4,
  FRACTIONAL_INDEX = 0.5;
import { tableAt } from '../src/content/table-value.mjs';
export function compareTableGroups(loaded, field) {
  const content = structuredClone(loaded.gameContent);
  const raw = new VmMemory(loaded.rom, undefined, null);
  for (const [name, group] of Object.entries(content[field]))
    for (const table of Object.values(group)) {
      const source = LOOKUP_TABLES.find((row) => row.name === table.name);
      const width =
        source.size === 1
          ? 1
          : source.size === DOUBLE_WORD_BYTES
            ? DOUBLE_WORD_BYTES
            : source.size === 'long'
              ? LONG_BYTES
              : 2;
      assert.equal(table.frontier, name + '_table_index_frontier');
      assert.equal(table.values.length, source.count);
      assert.equal(table.values, content.tableRecords.get(table.name));
      for (let index = 0; index < table.values.length; index++) {
        let expected = 0;
        for (let byte = 0; byte < width; byte++)
          expected += raw.read8(source.address + index * width + byte) * 2 ** (BYTE_BITS * byte);
        assert.equal(tableAt(table, index), expected, table.name + ',' + index);
      }
      for (const index of [-1, FRACTIONAL_INDEX, table.values.length])
        assert.throws(() => tableAt(table, index), {
          taskBoundary: true,
          reason: table.frontier,
          table: table.name,
          index,
        });
    }
  return content;
}
