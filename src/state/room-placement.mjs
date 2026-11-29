// Placement workspace shares room entry, creation and turn arguments. The saved
// member cursor uses ordinary indices; its compatibility word keeps doubled values.
import { objectCreationState } from './object-creation.mjs';
import { objectActionState } from './object-actions.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { OBJECT_CLASS_MASK } from '../data/wram.mjs';
export const ROOM_ACTOR_CLASS_MASK = OBJECT_CLASS_MASK;
const PLACEMENT_FIELDS = { actorFlags: 0x20, actorRecord: 0x23, actorsLeft: 0x29 };
const MEMBER_CURSOR = 0x26;
const states = new WeakMap();
export function roomPlacementState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    member = scratchWord(raw, MEMBER_CURSOR),
    descriptors = Object.fromEntries(
      Object.entries(PLACEMENT_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
    );
  descriptors.memberIndex = { get: () => member.get() / 2, set: (value) => member.set(value * 2) };
  state = Object.defineProperties(
    {
      room: roomTransitionState(wram),
      creation: objectCreationState(wram),
      action: objectActionState(wram),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
