// Shared random byte and caller arguments. The frame counter is the same owner
// used by waits; caller range/mask writes retain each entry's original timing.
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { stateField } from './named-fields.mjs';
import { frameControlState } from './frame-control.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
const DRAW_ARGUMENT = 0,
  RANGE_ARGUMENT = 2,
  MASK_ARGUMENT = 4;
const states = new WeakMap();
export function randomState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    { frame: frameControlState(wram) },
    {
      lastByte: stateField(raw, FRONTEND_FIELDS, frontendState, 'randomByte'),
      draw: scratchWord(raw, DRAW_ARGUMENT),
      range: scratchWord(raw, RANGE_ARGUMENT),
      mask: scratchWord(raw, MASK_ARGUMENT),
    },
  );
  states.set(wram, state);
  return state;
}
