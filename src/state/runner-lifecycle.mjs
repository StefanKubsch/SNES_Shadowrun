// Runner restoration and attribute lookup keep raw shared workspace access.
// Record offsets and the byte-only cursor bank remain compatibility fields.
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { scriptRecordState } from './object-records.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
const FIELDS = {
  player: SCENE_ROOM_FIELDS.playerObject.base,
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
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      weapon: Object.defineProperties(
        {},
        Object.fromEntries(
          Object.entries(WEAPON_BYTES).map(([name, at]) => [name, workspaceByte(wram, at)]),
        ),
      ),
      record: (id) => scriptRecordState(raw, id),
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      recordBank: workspaceByte(wram, RECORD_BANK),
      resourceBank: workspaceByte(wram, RESOURCE_BANK),
      refillDoubleMagic: workspaceByte(wram, REFILL_DOUBLE_MAGIC),
    },
  );
  states.set(wram, state);
  return state;
}
