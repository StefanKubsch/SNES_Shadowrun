// Shared movement workspace and flags. Turn arguments retain their caller aliases.
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { OBJECT_BLOCKED, OBJECT_COLLIDES, OBJECT_FALLS } from '../data/wram.mjs';
export const MOVEMENT_FLAGS = Object.freeze({
  blocked: OBJECT_BLOCKED,
  collides: OBJECT_COLLIDES,
  falls: OBJECT_FALLS,
});
const FIELDS = {
  objectArgument: 0,
  directionArgument: 2,
  distanceX: 0xa2,
  distanceY: 0xa5,
  negativeX: 0xa8,
  negativeY: 0xab,
};
const states = new WeakMap();
export function movementState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
