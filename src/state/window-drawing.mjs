// Window-list drawing workspace. Map offsets outside the window map stop the task.
import { scratchSlotFields } from './scratch-slots.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { windowMapField } from './windows-text.mjs';
const DRAWING_SLOTS = {
  mapRow: 0xc3,
  columns: 0xc6,
  attributes: 0xc9,
  cellsLeft: 0xcc,
  window: 0xcf,
  tile: 0xd2,
};
const states = new WeakMap();
export function windowDrawingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const fields = scratchSlotFields(wram, DRAWING_SLOTS);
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
