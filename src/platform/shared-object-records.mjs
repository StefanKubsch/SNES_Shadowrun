// Matrix copies overlay the final frame-count word, picture-change words and,
// for longer lists, neighbouring object fields. Route and project the two shared
// arrays here; they remain live animation state, with no second byte buffer.
import { OBJECT_STORAGE, SHARED_OBJECT_FIELDS } from '../state/shared-object-storage.mjs';

const views = new WeakMap();
export function sharedObjectRecords(wram) {
  let view = views.get(wram);
  if (!view) {
    const table = OBJECT_STORAGE.table(wram);
    view = Object.defineProperties(
      {},
      Object.fromEntries(
        Object.keys(SHARED_OBJECT_FIELDS).map((name) => [
          name,
          {
            enumerable: true,
            get: () => table[name],
          },
        ]),
      ),
    );
    views.set(wram, view);
  }
  return view;
}
const owner = Object.freeze({
  ...OBJECT_STORAGE,
  name: 'sharedObjectRecords',
  schema: SHARED_OBJECT_FIELDS,
  table: sharedObjectRecords,
  detach: sharedObjectRecords,
});

export const SHARED_OBJECT_RECORD_OWNER = owner;
export const detachSharedObjectRecords = owner.detach;
