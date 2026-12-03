// Shared random byte and caller arguments. The frame counter is the same owner
// used by waits; caller range/mask writes retain each entry's original timing.
import { frontendState } from './frontend.mjs';
import { ownedField } from './named-fields.mjs';
import { frameControlState } from './frame-control.mjs';
import { workspaceWord } from './workspace-words.mjs';
const DRAW_ARGUMENT = 0,
  RANGE_ARGUMENT = 2,
  MASK_ARGUMENT = 4;
const states = new WeakMap();
export function randomState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    { frame: frameControlState(wram) },
    {
      lastByte: ownedField(wram, frontendState, 'randomByte'),
      draw: workspaceWord(wram, DRAW_ARGUMENT),
      range: workspaceWord(wram, RANGE_ARGUMENT),
      mask: workspaceWord(wram, MASK_ARGUMENT),
    },
  );
  states.set(wram, state);
  return state;
}
