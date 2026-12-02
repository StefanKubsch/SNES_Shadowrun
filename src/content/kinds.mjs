// Live kind metadata for creation, script queries and glove names. Encoded table
// offsets and the original doubled-index carry remain a phase 4 content boundary.
// Read only the requested field: callers retain late reads and partial failures.
import { KIND_TABLE, KIND_FLAGS_OFFSET, KIND_VALUE_OFFSET } from '../data/kinds.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const entry = (kind) => {
  const twice = (kind * 2) & WORD_MASK;
  return (twice * 2 + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK;
};
const address = (kind, offset) => (KIND_TABLE + entry(kind) + offset) & LONG_MASK;
const byteWord = (mem, at) => mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// Creation and glove search read two bytes; script queries retain full word reads.
export const initialKindFlags = (mem, kind) => byteWord(mem, address(kind, KIND_FLAGS_OFFSET));
export const kindName = (mem, kind) => byteWord(mem, address(kind, 0));
export const kindValue = (mem, kind) => mem.read16(address(kind, KIND_VALUE_OFFSET));
export const kindFlags = (mem, kind) => mem.read16(address(kind, KIND_FLAGS_OFFSET));
