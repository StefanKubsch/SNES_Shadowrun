// Runner restoration and attribute lookup over the shared caller arguments; object
// records are the scene owner's actor records.
// Record offsets and the byte-only cursor bank remain compatibility fields.
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { actorRecordState } from './actor-records.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
const FIELDS = {
  objectArgument: 0,
  amount: 2,
  recordOffset: 2,
  recordPointer: 0xa2,
  resourcePointer: 0x6b,
  resourceDoubleMagic: 0x6b,
  resourceMaximum: 4,
};
const RECORD_BANK = 0xa4;
const WEAPON_BYTES = { kind: 2, damage: 4, range: 6 };
const RESOURCE_BANK = 0x6d,
  REFILL_DOUBLE_MAGIC = 0x68;
const states = new WeakMap();
export function runnerLifecycleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      weapon: Object.defineProperties(
        {},
        Object.fromEntries(
          Object.entries(WEAPON_BYTES).map(([name, at]) => [name, workspaceByte(wram, at)]),
        ),
      ),
      record: (id) => actorRecordState(wram, id),
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      player: ownedField(wram, sceneRoomState, 'playerObject'),
      recordBank: workspaceByte(wram, RECORD_BANK),
      resourceBank: workspaceByte(wram, RESOURCE_BANK),
      refillDoubleMagic: workspaceByte(wram, REFILL_DOUBLE_MAGIC),
    },
  );
  states.set(wram, state);
  return state;
}
