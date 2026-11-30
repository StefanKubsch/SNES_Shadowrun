// Cached object records over the independent field owner. Records resolve their
// arrays on each access so late detachment never leaves a stale storage view.
import { objectTable, OBJECT_SLOTS } from './objects.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

const HANDLE_STEP = Uint16Array.BYTES_PER_ELEMENT,
  games = new WeakMap();

// Ordinary array index in; the slot handle remains only for existing script and
// caller contracts. Allocated records do not copy any game fields.
export function objectEntry(wram, index) {
  if (!Number.isInteger(index) || index < 0 || index >= OBJECT_SLOTS)
    taskStop('object_index_required', { index });
  let entries = games.get(wram);
  if (!entries) games.set(wram, (entries = []));
  if (entries[index]) return entries[index];
  const entry = Object.defineProperty({}, 'slot', {
    enumerable: true,
    value: index * HANDLE_STEP,
  });
  for (const name of Object.keys(objectTable(wram)))
    Object.defineProperty(entry, name, {
      enumerable: true,
      get: () => objectTable(wram)[name][index],
      set: (value) => {
        objectTable(wram)[name][index] = value;
      },
    });
  entries[index] = entry;
  return entry;
}

export function findFreeObject(wram) {
  const kinds = objectTable(wram).kind;
  for (let index = kinds.length - 1; index >= 0; index--)
    if (kinds[index] & WORD_SIGN) return objectEntry(wram, index);
}
