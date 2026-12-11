// Combat-query caller arguments and nearest-member workspace.
// Result and object argument are the same shared word; distance fields retain
// movement aliases and are published only by the caller paths that produce them.
// The two distance words are the query's own (service-words.mjs); the nearest member
// at A8 lies on the text line pixels word (windows-text.mjs, step 270).
import { argumentWords } from './object-work.mjs';
import { serviceWords } from './service-words.mjs';
import { ownedField } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
// The caller arguments by position.
const ARGUMENTS = { objectArgument: 0, targetArgument: 1, result: 0 };
const distanceWords = serviceWords({ memberDistance: 0xa2, nearestDistance: 0xa5 });
const states = new WeakMap();
export function combatQueryState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      ...argumentWords(wram, ARGUMENTS),
      nearestMember: ownedField(wram, windowsText, 'textLinePixels'),
      ...distanceWords(wram),
    },
  );
  states.set(wram, state);
  return state;
}
