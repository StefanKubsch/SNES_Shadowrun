// Resolve a shared workspace word to its existing named owner. Complete words
// access the owner's array directly; odd and split words join two byte views, each
// on the owner of its byte. Only a byte no owner holds keeps the old byte image.
import { STATE_OWNERS } from './state-owners.mjs';
import { OBJECT_SCHEMA, objectTable } from './objects.mjs';
import { scratchByte } from './workspace.mjs';
import { ownedField } from './named-fields.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { objectWork } from './object-work.mjs';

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

// A diagnostic observer of addresses resolved onto an owner other than the caller
// argument owners (scratch slots, object work): such a field should be named by its
// owner. Tests use it over the golden traces; null in play.
let resolutionObserver = null;
export function observeOwnerResolution(observer) {
  const previous = resolutionObserver;
  resolutionObserver = observer;
  return () => {
    resolutionObserver = previous;
  };
}
const observe = (owner, name, at) => {
  if (resolutionObserver !== null && owner !== scratchSlots && owner !== objectWork)
    resolutionObserver(name, at);
};

export function workspaceWord(wram, at) {
  const field = ownedFields.find(
    ({ base, count, bytes, stride }) =>
      bytes === 2 &&
      at >= base &&
      at < base + count * stride &&
      Number.isInteger((at - base) / stride),
  );
  if (field) {
    const { owner, name, base, stride } = field;
    observe(owner, name, at);
    return ownedField(wram, owner, name, (at - base) / stride);
  }
  const low = workspaceByte(wram, at),
    high = workspaceByte(wram, at + 1);
  return {
    enumerable: true,
    get: () => low.get() | (high.get() << BYTE_BITS),
    set(value) {
      low.set(value & BYTE_MASK);
      high.set((value >>> BYTE_BITS) & BYTE_MASK);
    },
  };
}

// Window and menu caller words keep their non-enumerable public properties.
export function callerWord(wram, at) {
  const field = workspaceWord(wram, at);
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
  observe(field.owner, field.name, at);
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
