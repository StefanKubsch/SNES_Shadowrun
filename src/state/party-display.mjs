// Party rows share the text arguments, member cursor and maximum-magic workspace.
// Their health read is a raw byte, distinct from the status screen's bus word.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { objectWord, readStateByte } from './objects.mjs';
import { windowManagerState } from './windows.mjs';
import { STATE_COUNT } from '../data/actors.mjs';
const FIELDS = { member: 0x0e, name: 0x0a, maximumMagic: 8 };
const states = new WeakMap();
export function partyDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    {
      text: windowManagerState(raw),
      readHealth(slot) {
        const record = objectWord(mem, 'record', slot);
        return readStateByte(mem.wram, STATE_COUNT + record);
      },
    },
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)])),
  );
  states.set(mem, state);
  return state;
}
