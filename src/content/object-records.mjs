// Scene object definitions: named headers, parts and collision boxes. The loader
// supplies transitional identifiers; regular queries never consult cartridge bytes.
import { BYTE_BITS, BYTE_MASK, HEX_RADIX, WORD_SIGN } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Definition layout: src/data/object-types.mjs.
const HEADER_BYTES = 8,
  BOX_COUNT_OFFSET = 7,
  PART_BYTES = 5,
  BOX_BYTES = 6;
const PART_FIELDS = ['column', 'row', 'depth'],
  BOX_FIELDS = ['x', 'x_size', 'y', 'y_size', 'z', 'z_size'];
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
export function decodedObjectByte(mem, address) {
  const record = contentRecordAt(objectRecords(mem), address);
  if (!record) return undefined;
  const offset = address - record.token;
  if (offset === 0) return record.parts.length;
  if (offset === BOX_COUNT_OFFSET) return record.boxes.length;
  if (offset < BOX_COUNT_OFFSET) {
    const word = record.positions[Math.floor((offset - 1) / 2)];
    return (offset - 1) % 2 ? word >>> BYTE_BITS : word & BYTE_MASK;
  }
  const partOffset = offset - HEADER_BYTES;
  if (partOffset < record.parts.length * PART_BYTES) {
    const part = record.parts[Math.floor(partOffset / PART_BYTES)],
      field = partOffset % PART_BYTES;
    if (field < 2) {
      const word = part.graphic | (part.flip ? WORD_SIGN : 0);
      return field ? word >>> BYTE_BITS : word & BYTE_MASK;
    }
    return part[PART_FIELDS[field - 2]];
  }
  const boxOffset = partOffset - record.parts.length * PART_BYTES,
    box = record.boxes[Math.floor(boxOffset / BOX_BYTES)],
    field = boxOffset % BOX_BYTES;
  return box[BOX_FIELDS[field]] & BYTE_MASK;
}
