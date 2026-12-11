// An independent owner for named workspace fields: typed arrays plus the byte accessors
// that the byte boundary (objects.mjs) routes each owned byte to. A schema field is
// its shape { count, bytes, stride }; layout gives its work RAM base (state-layout.mjs).
// Fields of one owner must not overlap.
// An owner is resident: it holds its fields for every store from the first access on,
// importing the store's bytes once at that moment, so its bytes never take the old
// byte image path. detach names that moment explicitly (the live game calls it at
// construction); table is the same function.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

export function workOwner(schema, layout) {
  for (const name of Object.keys(schema))
    if (!Number.isInteger(layout?.[name])) throw Error(`state layout of ${name} required`);
  const tables = new WeakMap(),
    byteFields = [];
  for (const [name, { count, bytes, stride = bytes }] of Object.entries(schema))
    for (let index = 0, base = layout[name]; index < count; index++)
      for (let byte = 0; byte < bytes; byte++)
        byteFields[base + index * stride + byte] = { name, index, shift: byte * BYTE_BITS };
  function detach(wram) {
    let table = tables.get(wram);
    if (!table) {
      table = {};
      for (const [name, { count, bytes, stride = bytes }] of Object.entries(schema)) {
        const base = layout[name],
          values = bytes === 1 ? new Uint8Array(count) : new Uint16Array(count);
        for (let index = 0; index < count; index++) {
          const at = base + index * stride;
          values[index] = wram[at] | (bytes === 2 ? wram[at + 1] << BYTE_BITS : 0);
        }
        table[name] = values;
      }
      tables.set(wram, table);
    }
    return table;
  }
  const table = detach;
  return Object.freeze({
    schema,
    layout,
    table,
    detach,
    byte(wram, at) {
      const f = byteFields[at],
        values = f && table(wram);
      return values ? (values[f.name][f.index] >>> f.shift) & BYTE_MASK : undefined;
    },
    setByte(wram, at, value) {
      const f = byteFields[at],
        values = f && table(wram);
      if (!values) return false;
      const field = values[f.name],
        mask = BYTE_MASK << f.shift;
      field[f.index] = (field[f.index] & ~mask) | ((value & BYTE_MASK) << f.shift);
      return true;
    },
  });
}
