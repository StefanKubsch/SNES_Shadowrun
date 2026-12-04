// Combat-query caller arguments and nearest-member workspace.
// Result and object argument are the same shared word; distance fields retain
// movement aliases and are published only by the caller paths that produce them.
// The two distance words are the query's own (service-words.mjs); the nearest member
// at A8 lies on the text line pixels word (windows-text.mjs, step 270).
import { workspaceWord } from './workspace-words.mjs';
import { serviceWords } from './service-words.mjs';
import { ownedField } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
const FIELDS = { objectArgument: 0, targetArgument: 2, result: 0 };
const distanceWords = serviceWords({ memberDistance: 0xa2, nearestDistance: 0xa5 });
const states = new WeakMap();
export function combatQueryState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      nearestMember: ownedField(wram, windowsText, 'textLinePixels'),
      ...distanceWords(wram),
    },
  );
  states.set(wram, state);
  return state;
}
