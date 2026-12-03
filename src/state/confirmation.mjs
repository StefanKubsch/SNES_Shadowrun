// Confirmation windows retain their shared caller arguments and saved handle.
// The answer is held by the question sequence while window release uses them.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
const FIELDS = {
  result: 0,
  column: 2,
  row: 4,
  visibleRows: 6,
  list: 8,
  listBank: 0x0a,
  window: 0x0e,
};
const states = new WeakMap();
export function confirmationState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    { opening: windowManagerState(raw).opening },
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(mem.wram, at)]),
    ),
  );
  states.set(mem, state);
  return state;
}
