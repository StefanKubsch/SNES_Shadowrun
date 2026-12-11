// Original table and Matrix-animation extraction. Fixed source contracts and
// editable placement remain in src/data/tables.mjs.
import { LOOKUP_TABLES, MATRIX_ANIMATIONS, MATRIX_ANIMATIONS_END } from '../src/data/tables.mjs';
import { label, TEXT_BANK_SELECT } from '../src/data/rom-bytes.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';

// The "BB:AAAA" label of a text pointer word (src/data/rom-bytes.mjs, textPointerWord).
export const textPointerLabel = (w) =>
  `${w & TEXT_BANK_SELECT ? '9E' : '9D'}:${hex(w | LOROM_OFFSET)}`;
import {
  HEX_RADIX,
  WORD_HEX_DIGITS,
  WORD_BITS,
  BANK_MASK,
  BYTE_VALUES,
  BYTE_BITS,
  LONG_BYTES,
} from '../src/constants/bits.mjs';
const ENDS = { loop: 0xffff, stop: 0xfffe },
  DOUBLE_WORD_BYTES = 4;
const byteSize = (size) =>
  size === 1 || size === DOUBLE_WORD_BYTES ? size : size === 'long' ? LONG_BYTES : 2;
const hex = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(WORD_HEX_DIGITS, '0');
// A word as a value of its kind and back (null: not a value of the kind).
function decode(size, address, v) {
  if (size === 'text') return v ? textPointerLabel(v) : 0;
  if (size === 's2') return (v << WORD_BITS) >> WORD_BITS;
  if (size === 'hex') return hex(v);
  if (size === 'long') return label(v);
  if (size === 'pointer') return v ? label((address & BANK_MASK) | v) : 0;
  return v;
}
export function readTables(read8) {
  return LOOKUP_TABLES.map(({ name, address, size, count }) => ({
    name,
    address: label(address),
    values: Array.from({ length: count }, (_, k) => {
      const width = byteSize(size);
      let v = 0;
      for (let b = width - 1; b >= 0; b--) v = v * BYTE_VALUES + read8(address + width * k + b);
      return decode(size, address, v);
    }),
  }));
}

// Independent unsigned byte view for runtime content comparisons.
export function readNumericTables(read8) {
  return LOOKUP_TABLES.map(({ name, address, size, count }) => ({
    name,
    address: label(address),
    values: Array.from({ length: count }, (_, k) => {
      const width = byteSize(size);
      let value = 0;
      for (let b = width - 1; b >= 0; b--)
        value = value * BYTE_VALUES + read8(address + width * k + b);
      return value;
    }),
  }));
}

export function readAnimations(read8) {
  const lists = [];
  for (let at = MATRIX_ANIMATIONS; at < MATRIX_ANIMATIONS_END;) {
    const list = { address: label(at), pictures: [] };
    for (;;) {
      const v = read8(at) | (read8(at + 1) << BYTE_BITS);
      at += 2;
      if (v === ENDS.loop || v === ENDS.stop) {
        list.end = v === ENDS.loop ? 'loop' : 'stop';
        break;
      }
      list.pictures.push(hex(v));
    }
    lists.push(list);
  }
  return lists;
}
