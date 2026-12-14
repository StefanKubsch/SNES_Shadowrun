// Matrix palette selection, blink phases and shown cursor share object storage.
// These views add no owner or buffer: room objects and frontend overlays keep the
// same live words, including byte writes and diagnostic projection.
import { OBJECT_FIELDS, OBJECT_SLOTS, objectTable } from '../state/objects.mjs';
import { ownedField } from '../state/named-fields.mjs';
const WORD_BYTES = Uint16Array.BYTES_PER_ELEMENT;
const FIELDS = {
  colourCycleA: 0x133e,
  colourCycleB: 0x1340,
  textPalette: 0x1346,
  textCursorShown: 0x1352,
};
const states = new WeakMap();
export function matrixPresentationState(wram) {
  let state = states.get(wram);
  if (!state) {
    state = Object.defineProperties(
      {},
      Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => {
          const field = Object.keys(OBJECT_FIELDS).find(
            (key) =>
              at >= OBJECT_FIELDS[key] && at < OBJECT_FIELDS[key] + OBJECT_SLOTS * WORD_BYTES,
          );
          return [
            name,
            ownedField(wram, objectTable, field, (at - OBJECT_FIELDS[field]) / WORD_BYTES),
          ];
        }),
      ),
    );
    states.set(wram, state);
  }
  return state;
}
