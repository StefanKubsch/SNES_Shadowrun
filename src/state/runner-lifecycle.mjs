// Runner restoration and attribute lookup over the shared caller arguments; object
// records are the scene owner's actor records.
// Record offsets and the byte-only cursor bank remain compatibility fields.
import { sceneRoomState } from './scene-room.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
import { actorRecordState } from './actor-records.mjs';
import { argumentByte, argumentWords, objectWork } from './object-work.mjs';
import { scratchSlots } from './scratch-slots.mjs';
// The caller arguments by position; the record pointer is the object work word at A2
// and its bank the slot tail at A4.
const ARGUMENTS = { objectArgument: 0, amount: 1, recordOffset: 1, resourceMaximum: 2 };
// The refill flag at 68 is the low byte of the action menu's window word (windows-text.mjs,
// step 269), which it uses within a frame. The record cursor the original leaves at 6B to
// 6D is unread and not published (step 482).
// The weapon bytes are the low bytes of the second to fourth caller arguments.
const WEAPON_ARGUMENTS = { kind: 1, damage: 2, range: 3 };
const states = new WeakMap();
export function runnerLifecycleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      weapon: Object.defineProperties(
        {},
        Object.fromEntries(
          Object.entries(WEAPON_ARGUMENTS).map(([name, position]) => [
            name,
            argumentByte(wram, position, 0),
          ]),
        ),
      ),
      record: (id) => actorRecordState(wram, id),
    },
    {
      ...argumentWords(wram, ARGUMENTS),
      recordPointer: ownedField(wram, objectWork, 'blastCentre'),
      player: ownedField(wram, sceneRoomState, 'playerObject'),
      recordBank: ownedField(wram, scratchSlots, 'tailsA4', 0),
      refillDoubleMagic: ownedByte(wram, windowsText, 'actionWindow', 0, 0),
    },
  );
  states.set(wram, state);
  return state;
}
