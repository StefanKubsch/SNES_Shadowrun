// Animation selection and blast workspace. Action pointers alias caller words;
// blast damage is read again for every target, including after a waiting hit.
import { workspaceMemory } from './workspace.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import { ANIMATION_CLOCK_START, OBJECT_LAST_SLOT, OBJECT_HITTABLE } from '../data/wram.mjs';
export const ANIMATION_RESTART_CLOCK = ANIMATION_CLOCK_START;
export const LAST_BLAST_SLOT = OBJECT_LAST_SLOT;
export const BLAST_HITTABLE = OBJECT_HITTABLE;
const ACTION_FIELDS = {
  actorArgument: 'kind',
  actionArgument: 'x',
  directionArgument: 'y',
  roomDirection: 'blastCentre',
  entry: 'kind',
  entryBank: 'x',
  record: 'y',
  recordBank: 'height',
  directions: 'script',
  directionsBank: 'directionsBank',
  blastCentre: 'blastCentre',
  blastDamage: 'blastDamage',
};
const states = new WeakMap();
export function objectActionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(ACTION_FIELDS).map(([name, field]) => [
        name,
        stateField(raw, OBJECT_WORK_FIELDS, objectWork, field),
      ]),
    ),
  );
  states.set(wram, state);
  return state;
}
