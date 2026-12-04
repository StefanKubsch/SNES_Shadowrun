// Runner restoration and attribute lookup over the shared caller arguments; object
// records are the scene owner's actor records.
// Record offsets and the byte-only cursor bank remain compatibility fields.
import { sceneRoomState } from './scene-room.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
import { actorRecordState } from './actor-records.mjs';
import { argumentByte, argumentWords, objectWork } from './object-work.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
// The caller arguments by position; the record pointer is the object work word at A2
// and its bank the slot tail at A4.
const ARGUMENTS = { objectArgument: 0, amount: 1, recordOffset: 1, resourceMaximum: 2 };
// The resource record pointer and its bank byte (6B to 6D) are the lookup's own words
// (service-words.mjs); the bank is the high byte of the word at 6C, because 6E is
// not scratch. The refill flag at 68 is the low byte of the action menu's window word
// (windows-text.mjs, step 269), which it uses within a frame.
const resourceWords = serviceWords({ resourcePointer: 0x6b, bankWord: 0x6c });
// The weapon bytes are the low bytes of the second to fourth caller arguments.
const WEAPON_ARGUMENTS = { kind: 1, damage: 2, range: 3 };
const states = new WeakMap();
export function runnerLifecycleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const resource = resourceWords(wram);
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
      resourcePointer: resource.resourcePointer,
      resourceDoubleMagic: resource.resourcePointer,
      player: ownedField(wram, sceneRoomState, 'playerObject'),
      recordBank: ownedField(wram, scratchSlots, 'tailsA4', 0),
      resourceBank: {
        enumerable: true,
        get: () => resource.bankWord.get() >>> BYTE_BITS,
        set(value) {
          const { bankWord } = resource;
          bankWord.set((bankWord.get() & BYTE_MASK) | ((value & BYTE_MASK) << BYTE_BITS));
        },
      },
      refillDoubleMagic: ownedByte(wram, windowsText, 'actionWindow', 0, 0),
    },
  );
  states.set(wram, state);
  return state;
}
