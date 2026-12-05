// Window-screen setup and map composition over the existing independent owner.
// Map accesses stay unwrapped; the source bank retains its full word alias.
import { STATE_LAYOUT } from './state-layout.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { workspaceMemory } from './workspace.mjs';
import { ownedField } from './named-fields.mjs';
import { windowManagerState, windowState } from './windows.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
const STYLE_ARGUMENT = 0xd8;
const states = new WeakMap();
export function windowScreenState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      manager: windowManagerState(wram),
      slots: Array.from({ length: WINDOW_TEXT_FIELDS.active.count }, (_, index) =>
        windowState(wram, index * 2),
      ),
      readMap: (offset) => raw.read16Bank0(STATE_LAYOUT.windowsText.map + offset),
      writeMap: (offset, value) => raw.write16Bank0(STATE_LAYOUT.windowsText.map + offset, value),
    },
    {
      source: ownedField(wram, windowsText, 'mapSource'),
      sourceBank: ownedField(wram, windowsText, 'mapSourceBank'),
      styleArgument: scratchSlotField(wram, STYLE_ARGUMENT),
    },
  );
  states.set(wram, state);
  return state;
}
