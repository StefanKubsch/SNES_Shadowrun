// Window-list drawing workspace. Map offsets outside the window map stop the task.
import { scratchSlotFields } from './scratch-slots.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { windowMapField, windowsText } from './windows-text.mjs';
import { ownedField } from './named-fields.mjs';
const DRAWING_SLOTS = {
  mapRow: 0xc3,
  columns: 0xc6,
  attributes: 0xc9,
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
  state.writeMap = (offset, tile) => windowMapField(wram, offset).set(tile);
  states.set(wram, state);
  return state;
}
