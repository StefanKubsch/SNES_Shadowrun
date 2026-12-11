// Window-list drawing workspace; the row start is a window map cell.
import { scratchSlotFields } from './scratch-slots.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { windowsText } from './windows-text.mjs';
import { ownedField } from './named-fields.mjs';
const DRAWING_SLOTS = {
  mapRow: 0xc3,
  columns: 0xc6,
  palette: 0xc9,
  cellsLeft: 0xcc,
  window: 0xcf,
};
const states = new WeakMap();
export function windowDrawingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  // The tile word is the text character's storage (windows-text.mjs).
  const fields = {
    ...scratchSlotFields(wram, DRAWING_SLOTS),
    tile: ownedField(wram, windowsText, 'textCharacter'),
  };
  state = Object.defineProperties(
    {
      manager: windowManagerState(wram),
      record: (handle) => windowState(wram, handle),
    },
    fields,
  );
  states.set(wram, state);
  return state;
}
