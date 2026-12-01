// Window-screen setup and map composition over the existing independent owner.
// Map accesses stay unwrapped; the source bank retains its full word alias.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { stateField } from './named-fields.mjs';
import { windowManagerState, windowState } from './windows.mjs';
import { workspaceMemory } from './workspace.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
const STYLE_ARGUMENT = 0xd8;
const states = new WeakMap();
export function windowScreenState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      manager: windowManagerState(raw),
      slots: Array.from({ length: WINDOW_TEXT_FIELDS.active.count }, (_, index) =>
        windowState(raw, index * 2),
      ),
      readMap: (offset) => raw.read16Bank0(WINDOW_TEXT_FIELDS.map.base + offset),
      writeMap: (offset, value) => raw.write16Bank0(WINDOW_TEXT_FIELDS.map.base + offset, value),
    },
    {
      source: stateField(raw, WINDOW_TEXT_FIELDS, windowsText, 'mapSource'),
      sourceBank: stateField(raw, WINDOW_TEXT_FIELDS, windowsText, 'mapSourceBank'),
      styleArgument: scratchSlotField(raw, STYLE_ARGUMENT),
    },
  );
  states.set(wram, state);
  return state;
}
