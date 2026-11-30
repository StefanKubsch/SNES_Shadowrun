// Shared movement workspace and flags. Turn arguments retain their caller aliases.
import { workspaceMemory } from './workspace.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import { OBJECT_BLOCKED, OBJECT_COLLIDES, OBJECT_FALLS } from '../data/wram.mjs';
export const MOVEMENT_FLAGS = Object.freeze({
  blocked: OBJECT_BLOCKED,
  collides: OBJECT_COLLIDES,
  falls: OBJECT_FALLS,
});
const FIELDS = {
  objectArgument: 'kind',
  directionArgument: 'x',
  distanceX: 'blastCentre',
  distanceY: 'blastDamage',
  negativeX: 'negativeX',
  negativeY: 'negativeY',
};
const states = new WeakMap();
export function movementState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, field]) => [
        name,
        stateField(raw, OBJECT_WORK_FIELDS, objectWork, field),
      ]),
    ),
  );
  states.set(wram, state);
  return state;
}
