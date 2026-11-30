// Frame input, display and fade state shared by screen setup and frame jobs.
// Byte display writes preserve the adjacent byte of the existing word owner.
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
const states = new WeakMap();
export function gameFrameState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const mem = workspaceMemory(wram),
    fields = Object.fromEntries(
      [
        'padHeld',
        'padPrevious',
        'padPressed',
        'brightness',
        'mainLayers',
        'subLayers',
        'windowLayers',
        'hdmaChannels',
        'fade',
        'fadeFrames',
      ].map((name) => [name, stateField(mem, FRONTEND_FIELDS, frontendState, name)]),
    );
  state = Object.defineProperties({}, fields);
  Object.defineProperty(state, 'displayByte', {
    get: () => state.brightness & BYTE_MASK,
    set(value) {
      state.brightness = (state.brightness & ~BYTE_MASK) | (value & BYTE_MASK);
    },
  });
  states.set(wram, state);
  return state;
}
