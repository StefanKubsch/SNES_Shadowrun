// The status bar's tile map and calculation workspace retain unwrapped byte access.
// Long row loops may overwrite other state; no capacity checks or snapshots apply.
import { ownedField } from './named-fields.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { readStateByte } from './objects.mjs';
const FIELDS = { value: 0xa8, maximumSegments: 0xa2, maximumRemainder: 0xa5 };
const VALUE_BASE = 2;
const states = new WeakMap();
export function stateBarState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeTile: (offset, value) => raw.write16Bank0(WINDOW_TEXT_FIELDS.map.base + offset, value),
      readValue: (offset) => readStateByte(wram, VALUE_BASE + offset),
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      dialogWindow: ownedField(wram, windowsText, 'dialogWindow'),
    },
  );
  states.set(wram, state);
  return state;
}
