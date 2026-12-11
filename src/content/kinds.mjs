// Kind metadata for creation, script queries and glove names. Regular game kinds
// read the decoded asset. Original-index carry and raw-ROM tools keep the byte
// boundary below; only the requested field is read on that compatibility path.
import { KIND_TABLE, KIND_FLAGS_OFFSET, KIND_VALUE_OFFSET } from '../data/kinds.mjs';
import { textReference } from './texts.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const entry = (kind) => {
  const twice = (kind * 2) & WORD_MASK;
  return (twice * 2 + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK;
};
const address = (kind, offset) => (KIND_TABLE + entry(kind) + offset) & LONG_MASK;
const byteWord = (mem, at) => mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const record = (mem, kind) =>
  Number.isInteger(kind) && kind >= 0 ? mem.gameContent?.kinds[kind] : undefined;

// On the compatibility path creation and glove search read two bytes; script
// queries retain full word reads.
export const initialKindFlags = (mem, kind) =>
  record(mem, kind)?.flags ?? byteWord(mem, address(kind, KIND_FLAGS_OFFSET));
// The kind's name as a text reference.
export const kindName = (mem, kind) =>
  textReference(mem, record(mem, kind)?.name ?? byteWord(mem, address(kind, 0)));
export const kindValue = (mem, kind) =>
  record(mem, kind)?.value ?? mem.read16(address(kind, KIND_VALUE_OFFSET));
export const kindFlags = (mem, kind) =>
  record(mem, kind)?.flags ?? mem.read16(address(kind, KIND_FLAGS_OFFSET));
