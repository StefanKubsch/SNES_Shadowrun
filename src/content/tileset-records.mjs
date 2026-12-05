// Decoded tileset blocks and attributes indexed by loader-owned cursor tokens.
import { BYTE_BITS, BYTE_MASK, HEX_RADIX } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Four rows per block, two columns stored column first (src/data/tilesets.mjs).
const BLOCK_BYTES = 16;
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
    const ranges = sets.flatMap((set) => [
      { token: set.blocksToken, end: set.attributesToken, set, attributes: false },
      {
        token: set.attributesToken,
        end: set.attributesToken + set.blocks.length,
        set,
        attributes: true,
      },
    ]);
    catalogue = { sets, ranges };
    cache.set(content, catalogue);
  }
  return catalogue;
}
export function decodedTilesetByte(mem, address) {
  const record = contentRecordAt(tilesetRecords(mem)?.ranges, address);
  if (!record) return undefined;
  const offset = address - record.token;
  if (record.attributes) return record.set.blocks[offset].attribute;
  const block = record.set.blocks[Math.floor(offset / BLOCK_BYTES)],
    word = block.words[Math.floor((offset % BLOCK_BYTES) / 2)];
  return offset % 2 ? word >>> BYTE_BITS : word & BYTE_MASK;
}
