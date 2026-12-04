// Party rows share the text arguments, member cursor and maximum-magic workspace.
// A member's health is the count byte of its object's actor record.
import { argumentWords } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { objectWord } from './objects.mjs';
import { actorRecordState } from './actor-records.mjs';
import { windowManagerState } from './windows.mjs';
// The name and maximum magic are the sixth and fifth caller arguments (by position),
// the member cursor the scratch slot at 0E.
const ARGUMENTS = { name: 5, maximumMagic: 4 },
  MEMBER_SLOT = 0x0e;
const states = new WeakMap();
export function partyDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      text: windowManagerState(mem.wram),
      readHealth(slot) {
        return actorRecordState(mem.wram, objectWord(mem, 'record', slot)).count;
      },
    },
    {
      ...argumentWords(mem.wram, ARGUMENTS),
      member: scratchSlotField(mem.wram, MEMBER_SLOT),
    },
  );
  states.set(mem, state);
  return state;
}
