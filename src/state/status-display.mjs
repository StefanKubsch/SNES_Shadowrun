// Equipment display arguments share the text/window workspace. The selected spell
// uses its combat owner; health, karma and funds are read from their named owners
// (step 279).
import { argumentWords } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { windowManagerState } from './windows.mjs';
import { scriptServiceState } from './script-services.mjs';
import { combatState } from './combat.mjs';
import { ownedField } from './named-fields.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { scriptRecordState } from './object-records.mjs';
import { objectWord } from './objects.mjs';
const KIND_SCRATCH = 0x6b;
// The caller arguments by position.
const ARGUMENTS = {
  argument: 0,
  value: 1,
  high: 2,
  visibleRows: 3,
  maximumMagic: 4,
  list: 4,
  listBank: 5,
};
const states = new WeakMap();
export function statusDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      text: windowManagerState(mem.wram),
      opening: windowManagerState(mem.wram).opening,
      readHealth: (object) => scriptRecordState(mem, objectWord(mem, 'record', object)).count,
    },
    {
      ...argumentWords(mem.wram, ARGUMENTS),
      kindIndex: scratchSlotField(mem.wram, KIND_SCRATCH),
      spellName: ownedField(mem.wram, combatState, 'spellName'),
      player: { get: () => scriptServiceState(mem).player },
      targetTag: { get: () => scriptServiceState(mem).targetTag },
      targetObject: { get: () => scriptServiceState(mem).targetObject },
      karma: ownedField(mem.wram, sceneRoomState, 'karma'),
      fundsLow: ownedField(mem.wram, sceneRoomState, 'funds', 0),
      fundsHigh: ownedField(mem.wram, sceneRoomState, 'funds', 1),
    },
  );
  states.set(mem, state);
  return state;
}
