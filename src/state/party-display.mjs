// Party rows share the text arguments, member cursor and maximum-magic workspace.
// A member's health is the count byte of its object's actor record.
import { workspaceWord } from './workspace-words.mjs';
import { objectWord } from './objects.mjs';
import { actorRecordState } from './actor-records.mjs';
import { windowManagerState } from './windows.mjs';
const FIELDS = { member: 0x0e, name: 0x0a, maximumMagic: 8 };
const states = new WeakMap();
export function partyDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      text: windowManagerState(mem.wram),
      readHealth(slot) {
        return actorRecordState(mem.wram, objectWord(mem, 'record', slot)).count;
      },
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(mem.wram, at)]),
    ),
  );
  states.set(mem, state);
  return state;
}
