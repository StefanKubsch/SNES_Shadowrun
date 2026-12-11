// Decimal conversion shares low/high input words with status and text callers.
// Complete words use their shared owner; byte publications retain every alias.
import { argumentByte, argumentWords, objectWork } from './object-work.mjs';
import { ownedField } from './named-fields.mjs';
import { windowManagerState } from './windows.mjs';
// The number is the second and third caller argument (by position); the remainder and
// the digit offset are the object work words at A2 and A5.
const ARGUMENTS = { low: 1, high: 2 };
const LOW_ARGUMENT = 1;
const states = new WeakMap();
export function decimalTextState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    { text: windowManagerState(wram) },
    {
      ...argumentWords(wram, ARGUMENTS),
      remainderLow: ownedField(wram, objectWork, 'blastCentre'),
      digitOffset: ownedField(wram, objectWork, 'blastDamage'),
      lastDigit: argumentByte(wram, LOW_ARGUMENT, 0),
    },
  );
  states.set(wram, state);
  return state;
}
