// The status bar's tile map and calculation workspace. The shown value is the count
// byte of the actor record that the content word names.
import { ownedField } from './named-fields.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { actorRecordState } from './actor-records.mjs';
// The shown value lies on the text line pixels word (windows-text.mjs, step 270).
const FIELDS = { maximumSegments: 0xa2, maximumRemainder: 0xa5 };
const states = new WeakMap();
export function stateBarState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeTile: (offset, value) => raw.write16Bank0(WINDOW_TEXT_FIELDS.map.base + offset, value),
      readValue: (record) => actorRecordState(wram, record).count,
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      value: ownedField(wram, windowsText, 'textLinePixels'),
      dialogWindow: ownedField(wram, windowsText, 'dialogWindow'),
    },
  );
  states.set(wram, state);
  return state;
}
