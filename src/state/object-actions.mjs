// Animation selection and blast workspace. Action pointers alias caller words;
// blast damage is read again for every target, including after a waiting hit.
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { ANIMATION_CLOCK_START, OBJECT_LAST_SLOT, OBJECT_HITTABLE } from '../data/wram.mjs';
export const ANIMATION_RESTART_CLOCK = ANIMATION_CLOCK_START;
export const LAST_BLAST_SLOT = OBJECT_LAST_SLOT;
export const BLAST_HITTABLE = OBJECT_HITTABLE;
const ACTION_FIELDS = {
  actorArgument: 0,
  actionArgument: 2,
  directionArgument: 4,
  roomDirection: 0xa2,
  entry: 0,
  entryBank: 2,
  record: 4,
  recordBank: 6,
  directions: 8,
  directionsBank: 0x0a,
  blastCentre: 0xa2,
  blastDamage: 0xa5,
};
const states = new WeakMap();
export function objectActionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(ACTION_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
