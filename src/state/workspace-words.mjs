// Resolve a shared workspace word to its existing named owner. Complete words
// access the owner's array directly; odd, split and unowned words retain the
// caller's byte path.
import { STATE_OWNERS } from './state-owners.mjs';
import { OBJECT_SCHEMA, objectTable } from './objects.mjs';
import { scratchWord, scratchByte } from './workspace.mjs';
import { ownedField } from './named-fields.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

// Resolve only when constructing a cached descriptor. Retain one range per field,
// rather than allocating a lookup entry for every word in the large map buffers.
const ownedFields = [];
for (const [schema, owner] of [
  ...STATE_OWNERS.map(({ schema, table }) => [schema, table]),
  [OBJECT_SCHEMA, objectTable],
])
  for (const [name, { base, count, bytes, stride = bytes }] of Object.entries(schema)) {
    ownedFields.push({ owner, name, base, count, bytes, stride });
  }

export function workspaceWord(mem, at) {
  const field = ownedFields.find(
    ({ base, count, bytes, stride }) =>
      bytes === 2 &&
      at >= base &&
      at < base + count * stride &&
      Number.isInteger((at - base) / stride),
  );
  if (!field) return scratchWord(mem, at);
  const { owner, name, base, stride } = field;
  return ownedField(mem.wram, owner, name, (at - base) / stride);
}

// Window and menu caller words keep their non-enumerable public properties.
export function callerWord(mem, at) {
  const field = workspaceWord(mem, at);
  field.enumerable = false;
  return field;
}

// Byte views share the same owner as complete words, preserving the other byte
// of a word and the holes of strided fields.
export function workspaceByte(wram, at) {
  const field = ownedFields.find(({ base, count, bytes, stride }) => {
    const offset = at - base;
    return (
      Number.isInteger(offset) && offset >= 0 && offset < count * stride && offset % stride < bytes
    );
  });
  if (!field) return scratchByte(wram, at);
  const { owner, name, base, stride } = field,
    offset = at - base,
    index = Math.floor(offset / stride),
    shift = (offset % stride) * BYTE_BITS,
    mask = BYTE_MASK << shift;
  return {
    enumerable: true,
    get() {
      return (owner(wram)[name][index] >>> shift) & BYTE_MASK;
    },
    set(value) {
      const values = owner(wram)[name];
      values[index] = (values[index] & ~mask) | ((value & BYTE_MASK) << shift);
    },
  };
}
