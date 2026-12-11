// Validated numeric blocks retain their column-first words through worker cloning. The
// published block and attribute words hold the tileset index from 1
// (src/content/reference-codec.mjs).
import { decodeReference, referenceCodec } from './reference-codec.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
export const tilesetRecords = (mem) => mem.gameContent?.tilesetRecords ?? null;
const codec = (sets, field) => referenceCodec(sets.map((set) => set[field] & WORD_MASK));
export const tilesetReferences = (sets) => ({
  blocks: codec(sets, 'blocksToken'),
  attributes: codec(sets, 'attributesToken'),
});
// The loaded tileset both published words name, if any.
export const publishedTileset = (mem, state) =>
  state.blocks.offset === state.attributes.offset
    ? tilesetRecords(mem)?.sets[state.blocks.offset - 1]
    : undefined;
// The original address of a published cursor (kind blocks or attributes), for
// exceptional reads.
export const tilesetAddress = (mem, cursor, kind) =>
  (cursor.address & ~WORD_MASK) |
  decodeReference(mem.gameContent?.tilesetReferences?.[kind], cursor.offset);
