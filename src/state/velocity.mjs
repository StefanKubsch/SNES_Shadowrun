// Native movement/jump arguments and the velocity calculation's shared workspace.
// The room point cursor remains live until the caller captures its address.
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { roomTransitionState } from './room-transition.mjs';
const FIELDS = {
  objectArgument: 0,
  targetArgument: 2,
  halving: 4,
  distanceX: 0xa2,
  distanceY: 0xa5,
  signX: 0xa8,
  signY: 0xab,
  signHeight: 0xae,
  halfDivisor: 0xb1,
  pointX: 0xb4,
  pointY: 0xb7,
  pointHeight: 0xba,
};
const states = new WeakMap();
export function velocityState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    { pointList: roomTransitionState(wram).points },
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
