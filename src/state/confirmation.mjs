// Confirmation windows retain their shared caller arguments and saved handle.
// The answer is held by the question sequence while window release uses them.
import { argumentWords } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { windowManagerState } from './windows.mjs';
// The caller arguments by position; the saved handle is the scratch slot at 0E.
const ARGUMENTS = { result: 0, column: 1, row: 2, visibleRows: 3, list: 4, listBank: 5 },
  WINDOW_SLOT = 0x0e;
const states = new WeakMap();
export function confirmationState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    { opening: windowManagerState(mem.wram).opening },
    {
      ...argumentWords(mem.wram, ARGUMENTS),
      window: scratchSlotField(mem.wram, WINDOW_SLOT),
    },
  );
  states.set(mem, state);
  return state;
}
