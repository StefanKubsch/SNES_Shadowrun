// Frame input and fade progression shared by screen setup and frame jobs.
import { frontendState } from './frontend.mjs';
import { ownedField } from './named-fields.mjs';
const states = new WeakMap();
export function gameFrameState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const fields = Object.fromEntries(
    ['padHeld', 'padPrevious', 'padPressed', 'fade', 'fadeFrames'].map((name) => [
      name,
      ownedField(wram, frontendState, name),
    ]),
  );
  state = Object.defineProperties({}, fields);
  states.set(wram, state);
  return state;
}
