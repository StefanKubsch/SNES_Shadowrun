// Tilesets of the scene records (docs/ROM-FREE.md, step 2). $81:A117 takes the
// tileset byte n of a scene record and sets DP 11 = $8D:F1A0 + 2 n (blocks)
// and DP 14 = $8D:F1AC + 2 n (attributes), both in bank 8D
// (proof/system/main-scene-load.mjs). For each grid cell $81:8EDF reads block b:
// - the attribute byte at [14] + b, mapped by 8CE0 to the palette bits of
//   the tilemap words (palette slot, 7F:C980),
// - eight words at [11] + 16 b, written to the layer at 7E:76A8 + 76A8,
//   7728, 77A8, 7828 (left column, rows 0-3) and 76AA, 772A, 77AA, 782A
//   (right column); a zero word leaves its cell empty, others are interned
//   by 8E57 (bits 14-15 are compared with XOR C000).
// The six tilesets lie back to back from 8D:D0B0: blocks of tileset n, then
// its attributes, then tileset n + 1; the last ends at 8D:F1A0 where the
// pointer tables begin, and those end at 8D:F1B8 where the palette table
// begins. The block count of each tileset is (attributes - blocks) / 16 and
// equals the attribute bytes up to the next tileset (128, 80, 80, 24, 80,
// 104).
// Native form assets/vm-tilesets.json: per tileset its blocks, each with the
// attribute byte and the eight words in hex as four rows of two (left, right).
import { VmFault } from '../vm/memory.mjs';
import { BYTE_MASK, HEX_RADIX } from '../constants/bits.mjs';

export const TILESET_BLOCKS = 0x8df1a0,
  TILESET_ATTRIBUTES = 0x8df1ac,
  TILESETS = 6,
  TILESET_DATA = 0x8dd0b0;

export const BLOCK_ROWS = 4;
const BLOCK_WORDS = 2 * BLOCK_ROWS;
export const BLOCK_BYTES = 2 * BLOCK_WORDS;

// Lays the tilesets back to back from 8D:D0B0; the data must end before 8D:F1A0.
// Only tools write their bytes and both pointer tables (tools/image-content.mjs).
export function tilesetRecords({ tilesets }) {
  if (tilesets.length !== TILESETS) throw new VmFault('tilesets_required');
  let at = TILESET_DATA;
  const sets = [];
  tilesets.forEach(({ blocks }, n) => {
    if (!blocks.length) throw new VmFault('tileset_blocks_required', n);
    const attributes = at + BLOCK_BYTES * blocks.length;
    const set = { blocksToken: at, attributesToken: attributes, blocks: [] };
    sets.push(set);
    if (attributes + blocks.length > TILESET_BLOCKS) throw new VmFault('tileset_layout_changed', n);
    blocks.forEach(({ attribute, rows }) => {
      const source = rows.map((r) => r.split(' '));
      if (
        source.length !== BLOCK_ROWS ||
        source.some((r) => r.length !== 2 || r.some((v) => !/^[0-9A-F]{4}$/.test(v)))
      )
        throw new VmFault('tileset_words_required', n);
      if (!Number.isInteger(attribute) || attribute < 0 || attribute > BYTE_MASK)
        throw new VmFault('tileset_attribute_required', n);
      const words = Array.from({ length: BLOCK_WORDS }, (_, i) =>
        parseInt(source[i % BLOCK_ROWS][Math.floor(i / BLOCK_ROWS)], HEX_RADIX),
      );
      set.blocks.push({ attribute, words });
    });
    at = attributes + blocks.length;
  });
  return { sets };
}
