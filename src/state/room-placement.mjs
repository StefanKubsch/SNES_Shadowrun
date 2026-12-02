// Placement workspace and room entry state. The saved
// member cursor uses ordinary indices; its compatibility word keeps doubled values.
import { roomTransitionState } from './room-transition.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { OBJECT_CLASS_MASK } from '../data/wram.mjs';
export const ROOM_ACTOR_CLASS_MASK = OBJECT_CLASS_MASK;
const PLACEMENT_FIELDS = { actorFlags: 0x20, actorRecord: 0x23, actorsLeft: 0x29 };
const MEMBER_CURSOR = 0x26;
const states = new WeakMap();
export function roomPlacementState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    member = workspaceWord(raw, MEMBER_CURSOR),
    descriptors = Object.fromEntries(
      Object.entries(PLACEMENT_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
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
