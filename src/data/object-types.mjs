// Object types of the scene records (docs/ROM-FREE.md, step 2). The type of a
// scene object indexes the word table $8A:C36A; the word points to the type's
// definition in bank 8A. Readers: $81:903E draws the parts
// (proof/system/main-scene-layers.mjs), $81:84DE builds the collision boxes
// (proof/system/main-scene-collision.mjs). A definition is
// - a header of 8 bytes: byte 0 the number of parts; the words at 1 and 3,
//   added by 903E to its screen field (DP 2C) for an unflipped or flipped
//   object; the word at 5, added to DP 2F; byte 7 the number of boxes,
// - per part 5 bytes (903E): a word whose bits 0-14 select the graphic in the
//   table $96:C3FA (3 bytes per entry) and whose bit 15 flips it; a byte
//   added to the column (DP 38); a byte added as the high byte of DP 38
//   (subtracted when the object is flipped); a byte added to DP 2F,
// - per box 6 bytes (84DE): for each of three axes, in the order of the DP
//   fields 1A, 1D and 20 (1A and 1D swap for a flipped object), a signed
//   start byte (84CF) and an unsigned size byte.
// The 548 definitions lie back to back in type order from 8A:883E and end
// exactly at the table, which has one ascending pointer per type and ends at
// 8A:C7B2, where a packed stream begins.
// Native form assets/vm-objects.json: per type its header words in hex,
// parts and boxes.
import { VmFault } from '../vm/memory.mjs';
import {
  BYTE_MASK,
  HEX_RADIX,
  WORD_HEX_DIGITS,
  BYTE_VALUES,
  INT8_MAX,
  INT8_MIN,
  WORD_SIGN,
} from '../constants/bits.mjs';

export const OBJECT_TABLE = 0x8ac36a,
  OBJECT_TYPES = 548,
  OBJECT_DATA = 0x8a883e;
// The header, a part (graphic word, bit 15 flips it, then three bytes) and a box (start
// and size byte per axis); field offsets: tools/original-layout-constants.mjs.
export const HEADER_BYTES = 8,
  PART_BYTES = 5,
  PART_GRAPHIC_MASK = WORD_SIGN - 1,
  BOX_BYTES = 6;

export const signed = (v) => (v > INT8_MAX ? v - BYTE_VALUES : v);

const need = (ok, reason, n) => {
  if (!ok) throw new VmFault(reason, n);
};
const inRange = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;

// Lays the definitions back to back from 8A:883E; they must end before the table.
// Only tools write their bytes and the table (tools/image-content.mjs).
export function objectTypeRecords({ types }) {
  need(types.length === OBJECT_TYPES, 'object_types_required');
  const hex = (text, n) => {
    need(new RegExp(`^[0-9A-F]{${WORD_HEX_DIGITS}}$`).test(text), 'object_header_required', n);
    return parseInt(text, HEX_RADIX);
  };
  let at = OBJECT_DATA;
  const records = [];
  types.forEach((t, n) => {
    need(t.parts.length < BYTE_VALUES && t.boxes.length < BYTE_VALUES, 'object_count_required', n);
    const end = at + HEADER_BYTES + PART_BYTES * t.parts.length + BOX_BYTES * t.boxes.length;
    need(end <= OBJECT_TABLE, 'object_layout_changed', n);
    const positions = [t.offset, t.offset_flipped, t.offset_2f].map((value) => hex(value, n));
    t.parts.forEach((p) => {
      need(
        inRange(p.graphic, 0, PART_GRAPHIC_MASK) &&
          [p.column, p.row, p.depth].every((v) => inRange(v, 0, BYTE_MASK)),
        'object_part_required',
        n,
      );
    });
    t.boxes.forEach((b) => {
      need(
        [b.x, b.y, b.z].every((v) => inRange(v, INT8_MIN, INT8_MAX)) &&
          [b.x_size, b.y_size, b.z_size].every((v) => inRange(v, 0, BYTE_MASK)),
        'object_box_required',
        n,
      );
    });
    records.push({ token: at, end, positions, parts: t.parts, boxes: t.boxes });
    at = end;
  });
  return records;
}
