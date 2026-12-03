// Window-list drawing workspace. Map offsets outside the window map stop the task.
import { workspaceMemory } from './workspace.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField } from './named-fields.mjs';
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
  const mem = workspaceMemory(wram),
    fields = scratchSlotFields(wram, DRAWING_SLOTS);
  state = Object.defineProperties(
    {
      manager: windowManagerState(wram),
      record: (handle) => windowState(mem, handle),
    },
    fields,
  );
  const cells = new Map();
  state.writeMap = (offset, tile) => {
    let field = cells.get(offset);
    if (!field) {
      field = indexedField(mem.wram, WINDOW_TEXT_FIELDS, windowsText, 'map', offset / 2);
      cells.set(offset, field);
    }
    field.set(tile);
  };
  states.set(wram, state);
  return state;
}
