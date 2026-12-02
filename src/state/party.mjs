// Party members share the combat owner's saved fields. Member numbers are ordinary
// array indices; lastMember is -1 for an empty party. Only this migration bridge
// knows the old doubled indices used by scripts and unmigrated callers.
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// Two original paths index the four member rows past their end: removing the last
// of four members copies the row after it (80:A2B5, src/game/group-members.mjs), and
// the Matrix entry searches the party from the decker's runner row downwards
// (src/game/matrix-enter.mjs). Those rows continue in the fields laid out after each
// member field.
const combat = (name) => [combatState, COMBAT_FIELDS, name],
  actorRecords = [sceneRoomState, SCENE_ROOM_FIELDS, 'actorRecords'];
const MEMBER_FIELDS = Object.freeze({
  kind: [combat('groupObjects'), combat('groupNumbers'), combat('groupPositions'), actorRecords],
  number: [combat('groupNumbers'), combat('groupPositions'), actorRecords],
  position: [combat('groupPositions'), actorRecords],
  slot: [combat('groupSlots'), combat('fightIndex'), combat('fightObjects')],
});
const BYTES_PER_WORD = 2;

const states = new WeakMap();
export function partyState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const records = new Map();
  state = Object.defineProperties(
    {},
    {
      lastIndex: ownedField(mem.wram, combatState, 'groupIndex'),
      leaderOnly: ownedField(mem.wram, combatState, 'leaderOnly'),
      lastMember: {
        get() {
          const value = state.lastIndex;
          return (value & WORD_SIGN ? value - WORD_MASK - 1 : value) / 2;
        },
        set(value) {
          state.lastIndex = value * 2;
        },
      },
    },
  );
  state.member = (index) => {
    let record = records.get(index);
    if (!record) {
      record = Object.defineProperties(
        {},
        Object.fromEntries(
          Object.entries(MEMBER_FIELDS).map(([name, segments]) => [
            name,
            continuedWord(mem.wram, segments, index * BYTES_PER_WORD),
          ]),
        ),
      );
      records.set(index, record);
    }
    return record;
  };
  states.set(mem, state);
  return state;
}
