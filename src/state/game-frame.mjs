// Frame input, display and fade state shared by screen setup and frame jobs.
// The encoded display shadow belongs to the platform; fade progression stays here.
import { frontendState } from './frontend.mjs';
import { ownedField } from './named-fields.mjs';
import { screenShadows } from '../platform/screen-shadows.mjs';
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
  fields.brightness = ownedField(wram, screenShadows, 'brightness');
  state = Object.defineProperties({}, fields);
  states.set(wram, state);
  return state;
}
