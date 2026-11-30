// Independent shared arguments for object services. The schema describes only
// compatibility import/projection; live creation reads the named arrays directly.
// Other callers' overlapping words reach this same owner through the byte boundary.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
const field = (base, bytes = 2) => Object.freeze({ base, count: 1, bytes, stride: bytes });
export const OBJECT_WORK_FIELDS = Object.freeze({
  kind: field(0),
  x: field(2),
  y: field(4),
  height: field(6),
  script: field(8),
  itemRecord: field(0x29),
  itemFlags: field(0x2c),
});
const tables = new WeakMap(),
  byteFields = [];
for (const [name, { base, bytes }] of Object.entries(OBJECT_WORK_FIELDS))
  for (let byte = 0; byte < bytes; byte++)
    byteFields[base + byte] = { name, shift: byte * BYTE_BITS };
export const objectWork = (wram) => tables.get(wram);
export function detachObjectWork(wram) {
  let table = tables.get(wram);
  if (!table) {
    table = {};
    for (const [name, { base, bytes }] of Object.entries(OBJECT_WORK_FIELDS))
      table[name] =
        bytes === 1
          ? Uint8Array.of(wram[base])
          : Uint16Array.of(wram[base] | (wram[base + 1] << BYTE_BITS));
    tables.set(wram, table);
  }
  return table;
}
export function objectWorkByte(wram, at) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  return f ? (table[f.name][0] >>> f.shift) & BYTE_MASK : undefined;
}
export function setObjectWorkByte(wram, at, value) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  if (!f) return false;
  const values = table[f.name],
    mask = BYTE_MASK << f.shift;
  values[0] = (values[0] & ~mask) | ((value & BYTE_MASK) << f.shift);
  return true;
}
