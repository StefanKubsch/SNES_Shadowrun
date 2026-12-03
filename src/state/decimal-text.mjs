// Decimal conversion shares low/high input words with status and text callers.
// Complete words use their shared owner; byte publications retain every alias.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
const FIELDS = { low: 2, high: 4, remainderLow: 0xa2, digitOffset: 0xa5 };
const LOW_BYTE = 2;
const states = new WeakMap();
export function decimalTextState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    { text: windowManagerState(raw) },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      lastDigit: workspaceByte(wram, LOW_BYTE),
    },
  );
  states.set(wram, state);
  return state;
}
