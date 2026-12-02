// Combat-query caller arguments and nearest-member workspace.
// Result and object argument are the same shared word; distance fields retain
// movement aliases and are published only by the caller paths that produce them.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
const FIELDS = {
  objectArgument: 0,
  targetArgument: 2,
  result: 0,
  memberDistance: 0xa2,
  nearestDistance: 0xa5,
  nearestMember: 0xa8,
};
const states = new WeakMap();
export function combatQueryState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
