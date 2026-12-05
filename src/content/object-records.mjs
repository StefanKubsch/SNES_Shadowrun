// Scene object definitions: named headers, parts and collision boxes. The loader
// supplies transitional identifiers; regular queries never consult cartridge bytes.
import { HEX_RADIX } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Definition layout: src/data/object-types.mjs.
const HEADER_BYTES = 8,
  PART_BYTES = 5,
  BOX_BYTES = 6;
const cache = new WeakMap();
export function objectRecords(mem) {
  const content = mem.gameContent;
  if (!content?.objectLayout) return null;
  let records = cache.get(content);
  if (!records) {
    records = content.objectRows.map((row, index) => {
      const token = content.objectLayout[index];
      return {
        ...row,
        token,
        positions: [row.offset, row.offset_flipped, row.offset_2f].map((value) =>
          parseInt(value, HEX_RADIX),
        ),
        end: token + HEADER_BYTES + row.parts.length * PART_BYTES + row.boxes.length * BOX_BYTES,
      };
    });
    cache.set(content, records);
  }
  return records;
}
export function sceneDefinition(mem, address) {
  const record = contentRecordAt(objectRecords(mem), address);
  return record?.token === address ? record : undefined;
}
