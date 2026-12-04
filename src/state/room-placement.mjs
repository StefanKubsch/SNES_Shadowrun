// Placement workspace and room entry state. The saved
// member cursor uses ordinary indices; its compatibility word keeps doubled values.
import { roomTransitionState } from './room-transition.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { ownedField } from './named-fields.mjs';
import { OBJECT_CLASS_MASK } from '../data/wram.mjs';
export const ROOM_ACTOR_CLASS_MASK = OBJECT_CLASS_MASK;
// The actor flags and actors left are the object work clock sum (20) and item record
// (29) words; the actor record and member cursor the scratch slots at 23 and 26.
const ACTOR_RECORD_SLOT = 0x23,
  MEMBER_CURSOR = 0x26;
const states = new WeakMap();
export function roomPlacementState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const member = scratchSlotField(wram, MEMBER_CURSOR),
    descriptors = Object.fromEntries(
      Object.entries({
        actorFlags: ownedField(wram, objectWork, 'clockSum'),
        actorRecord: scratchSlotField(wram, ACTOR_RECORD_SLOT),
        actorsLeft: ownedField(wram, objectWork, 'itemRecord'),
      }),
    );
  descriptors.memberIndex = { get: () => member.get() / 2, set: (value) => member.set(value * 2) };
  state = Object.defineProperties(
    {
      room: roomTransitionState(wram),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
