// Shared movement workspace and flags. Turn arguments retain their caller aliases.
import { objectWorkField } from './object-work.mjs';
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
  state = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, field]) => [name, objectWorkField(wram, field)]),
    ),
  );
  states.set(wram, state);
  return state;
}
