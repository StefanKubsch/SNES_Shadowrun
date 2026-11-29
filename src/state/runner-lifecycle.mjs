// Runner restoration and attribute lookup keep raw shared workspace access.
// Record offsets and the byte-only cursor bank remain compatibility fields.
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { scriptRecordState } from './object-records.mjs';
import { workspaceMemory, scratchWord, scratchByte } from './workspace.mjs';
const FIELDS = {
  player: SCENE_ROOM_FIELDS.playerObject.base,
  objectArgument: 0,
  recordOffset: 2,
  recordPointer: 0xa2,
};
const RECORD_BANK = 0xa4;
const states = new WeakMap();
export function runnerLifecycleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    { record: (id) => scriptRecordState(raw, id) },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
      ),
      recordBank: scratchByte(wram, RECORD_BANK),
    },
  );
  states.set(wram, state);
  return state;
}
