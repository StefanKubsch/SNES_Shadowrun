// The status bar's tile map and calculation workspace. The shown value is the count
// byte of the actor record that the content word names.
import { STATE_LAYOUT } from './state-layout.mjs';
import { ownedField } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
import { workspaceMemory } from './workspace.mjs';
import { objectWork } from './object-work.mjs';
import { actorRecordState } from './actor-records.mjs';
// The shown value lies on the text line pixels word (windows-text.mjs, step 270).
// The maximum's segments and remainder are the object work words at A2 and A5.
const FIELDS = { maximumSegments: 'blastCentre', maximumRemainder: 'blastDamage' };
const states = new WeakMap();
export function stateBarState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeTile: (offset, value) => raw.write16Bank0(STATE_LAYOUT.windowsText.map + offset, value),
      readValue: (record) => actorRecordState(wram, record).count,
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, field]) => [name, ownedField(wram, objectWork, field)]),
      ),
      value: ownedField(wram, windowsText, 'textLinePixels'),
      dialogWindow: ownedField(wram, windowsText, 'dialogWindow'),
    },
  );
  states.set(wram, state);
  return state;
}
