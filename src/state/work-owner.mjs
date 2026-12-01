// An independent owner for named workspace fields: typed arrays imported once from
// the old byte image when the live game detaches it, plus the byte accessors that
// the byte boundary (objects.mjs) routes each owned byte to. A schema field is
// { base, count, bytes, stride }; fields of one owner must not overlap.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

export function workOwner(schema) {
  const tables = new WeakMap(),
    byteFields = [];
  for (const [name, { base, count, bytes, stride = bytes }] of Object.entries(schema))
    for (let index = 0; index < count; index++)
      for (let byte = 0; byte < bytes; byte++)
        byteFields[base + index * stride + byte] = { name, index, shift: byte * BYTE_BITS };
  return Object.freeze({
    schema,
    table: (wram) => tables.get(wram),
    detach(wram) {
      let table = tables.get(wram);
      if (!table) {
        table = {};
        for (const [name, { base, count, bytes, stride = bytes }] of Object.entries(schema)) {
          const values = bytes === 1 ? new Uint8Array(count) : new Uint16Array(count);
          for (let index = 0; index < count; index++) {
            const at = base + index * stride;
            values[index] = wram[at] | (bytes === 2 ? wram[at + 1] << BYTE_BITS : 0);
          }
          table[name] = values;
        }
        tables.set(wram, table);
      }
      return table;
    },
    byte(wram, at) {
      const table = tables.get(wram),
        f = table && byteFields[at];
      return f ? (table[f.name][f.index] >>> f.shift) & BYTE_MASK : undefined;
    },
    setByte(wram, at, value) {
      const table = tables.get(wram),
        f = table && byteFields[at];
      if (!f) return false;
      const values = table[f.name],
        mask = BYTE_MASK << f.shift;
      values[f.index] = (values[f.index] & ~mask) | ((value & BYTE_MASK) << f.shift);
      return true;
    },
  });
}
