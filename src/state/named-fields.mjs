// Temporary bridge from named records to the existing state owners. Live records
// share their typed arrays; diagnostic fixtures and out-of-range aliases still use
// the original schema. The bridge goes with the remaining legacy state schemas.
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, WORD_MASK, LONG_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

export function stateField(mem, schema, owner, name, index = 0, bankBase = WRAM_BASE) {
  const { base, count, bytes, stride = bytes } = schema[name],
    address = (bankBase + base + index * stride) & LONG_MASK,
    inRange = Number.isInteger(index) && index >= 0 && index < count,
    mask = bytes === 1 ? BYTE_MASK : WORD_MASK;
  return {
    enumerable: true,
    get() {
      if (inRange) return owner(mem.wram)[name][index];
      return bytes === 1 ? mem.read8(address) : mem.read16(address);
    },
    set(value) {
      if (inRange) owner(mem.wram)[name][index] = value & mask;
      else if (bytes === 1) mem.write8(address, value & mask);
      else mem.write16(address, value & mask);
    },
  };
}

// A named field at a fixed, valid index. It needs no fallback: the owner holds the
// field for every store, and typed array stores wrap values like the masked path.
export function ownedField(wram, owner, name, index = 0) {
  return {
    enumerable: true,
    get: () => owner(wram)[name][index],
    set(value) {
      owner(wram)[name][index] = value;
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
