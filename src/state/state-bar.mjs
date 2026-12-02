// The status bar's tile map and calculation workspace. The shown value is the count
// byte of the actor record that the content word names (its offset from 7E:0002).
import { ownedField } from './named-fields.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { actorRecordState } from './actor-records.mjs';
const FIELDS = { value: 0xa8, maximumSegments: 0xa2, maximumRemainder: 0xa5 };
const states = new WeakMap();
export function stateBarState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeTile: (offset, value) => raw.write16Bank0(WINDOW_TEXT_FIELDS.map.base + offset, value),
      readValue: (record) => actorRecordState(raw, record).count,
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
