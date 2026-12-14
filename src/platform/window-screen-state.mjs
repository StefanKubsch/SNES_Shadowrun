// Window-screen setup over the existing independent owner; the source bank retains its
// full word alias. The window map itself is written by src/platform/window-map.mjs.
import { WINDOW_TEXT_FIELDS, windowsText } from '../state/windows-text.mjs';
import { ownedField } from '../state/named-fields.mjs';
import { windowManagerState, windowState } from '../state/windows.mjs';
import { scratchSlotField } from '../state/scratch-slots.mjs';
const STYLE_ARGUMENT = 0xd8;
const states = new WeakMap();
export function windowScreenState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      manager: windowManagerState(wram),
      slots: Array.from({ length: WINDOW_TEXT_FIELDS.active.count }, (_, index) =>
        windowState(wram, index * 2),
      ),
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
