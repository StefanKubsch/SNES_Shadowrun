// Named fields of the independent state owners. A field at a fixed valid index needs
// no bounds check; a field at a run-time index stops the task outside its span.
import { taskStop } from '../system/task-stop.mjs';

// A named field at a fixed, valid index. It needs no fallback: the owner holds the
// field for every store, and typed array stores wrap values to the field width.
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
