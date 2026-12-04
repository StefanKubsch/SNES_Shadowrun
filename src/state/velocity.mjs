// Native movement/jump arguments and the velocity calculation's shared workspace.
// The room point cursor remains live until the caller captures its address.
// Arguments and distances share the object work words; the signs, divisor and
// target point use the shared scratch slots.
import { roomTransitionState } from './room-transition.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
const WORK_FIELDS = {
  objectArgument: 'kind',
  targetArgument: 'x',
  halving: 'y',
  distanceX: 'blastCentre',
  distanceY: 'blastDamage',
  signX: 'negativeX',
  signY: 'negativeY',
};
const SLOT_FIELDS = {
  halfDivisor: 0xb1,
  pointX: 0xb4,
  pointY: 0xb7,
  pointHeight: 0xba,
};
const states = new WeakMap();
export function velocityState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    { pointList: roomTransitionState(wram).points },
    {
      ...Object.fromEntries(
        Object.entries(WORK_FIELDS).map(([name, field]) => [
          name,
          ownedField(wram, objectWork, field),
        ]),
      ),
      ...scratchSlotFields(wram, SLOT_FIELDS),
      // The sign height is the text style's storage (windows-text.mjs).
      signHeight: ownedField(wram, windowsText, 'textStyle'),
    },
  );
  states.set(wram, state);
  return state;
}
