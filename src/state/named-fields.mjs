// Named fields of the independent state owners. A field at a fixed valid index needs
// no bounds check; a field at a run-time index stops the task outside its span.
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

// A named field at a fixed, valid index. It needs no fallback: the owner holds the
// field for every store, and typed array stores wrap values to the field width.
// An owner is resident (work-owner.mjs): its field array for a store never changes,
// so the first access resolves it once. Resolving at that access, not here, keeps
// the moment the owner imports the store's bytes.
export function ownedField(wram, owner, name, index = 0) {
  let values = null;
  return {
    enumerable: true,
    get: () => (values ??= owner(wram)[name])[index],
    set(value) {
      (values ??= owner(wram)[name])[index] = value;
    },
  };
}

// One byte (0 low, 1 high) of a named word field at a fixed, valid index.
export function ownedByte(wram, owner, name, index, byte) {
  const shift = byte * BYTE_BITS,
    mask = BYTE_MASK << shift;
  let values = null;
  return {
    enumerable: true,
    get: () => ((values ??= owner(wram)[name])[index] >>> shift) & BYTE_MASK,
    set(value) {
      values ??= owner(wram)[name];
      values[index] = (values[index] & ~mask) | ((value & BYTE_MASK) << shift);
    },
  };
}

// A word the original reads and writes whole over two byte fields (or entries):
// low and high are byte descriptors, such as ownedField over byte fields.
export function joinedWord(low, high) {
  return {
    enumerable: true,
    get: () => low.get() | (high.get() << BYTE_BITS),
    set(value) {
      low.set(value & BYTE_MASK);
      high.set((value >>> BYTE_BITS) & BYTE_MASK);
    },
  };
}

// A named field at a run-time index. An index outside the field stops the task; the
// original would reach a neighbouring field there, which no reviewed caller does
// (callers that do reach a neighbour name it, see continued-fields.mjs).
export function indexedField(wram, schema, owner, name, index) {
  if (!Number.isInteger(index) || index < 0 || index >= schema[name].count)
    taskStop('state_index_open', { name, index });
  return ownedField(wram, owner, name, index);
}
