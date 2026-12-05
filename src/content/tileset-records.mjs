// Decoded tileset blocks and attributes indexed by loader-owned cursor tokens.
import { HEX_RADIX } from '../constants/bits.mjs';

// Four rows per block, two columns stored column first (src/data/tilesets.mjs).
const cache = new WeakMap();
export function tilesetRecords(mem) {
  const content = mem.gameContent;
  if (!content?.tilesetLayout) return null;
  let catalogue = cache.get(content);
  if (!catalogue) {
    const sets = content.tilesetRows.map((row, index) => {
      const blocks = row.blocks.map((block) => {
        const rows = block.rows.map((row) =>
          row.split(' ').map((value) => parseInt(value, HEX_RADIX)),
        );
        return {
          attribute: block.attribute,
          words: [...rows.map((row) => row[0]), ...rows.map((row) => row[1])],
        };
      });
      return { ...content.tilesetLayout[index], blocks };
    });
    catalogue = { sets };
    cache.set(content, catalogue);
  }
  return catalogue;
}
