// Shared random byte and caller arguments. The frame counter is the same owner
// used by waits; caller range/mask writes retain each entry's original timing.
import { frontendState } from './frontend.mjs';
import { ownedField } from './named-fields.mjs';
import { frameControlState } from './frame-control.mjs';
import { objectWork } from './object-work.mjs';
// The caller arguments are the first three object work words (direct page 0, 2 and 4):
// the drawn value in the kind word, the range in x and the mask in y.
const states = new WeakMap();
export function randomState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    { frame: frameControlState(wram) },
    {
      lastByte: ownedField(wram, frontendState, 'randomByte'),
      draw: ownedField(wram, objectWork, 'kind'),
      range: ownedField(wram, objectWork, 'x'),
      mask: ownedField(wram, objectWork, 'y'),
    },
  );
  states.set(wram, state);
  return state;
}
