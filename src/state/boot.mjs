// Boot workspace and reset residue. The reset bytes are observable shared storage;
// hardware register initialization stays in the platform service.
import { lowPageWord } from './scratch-slots.mjs';

import { CODE_BANK } from '../constants/memory-map.mjs';
// Boot screens clear the word at direct page 10: the scratch slot tail there and the
// low byte of the object work pointer offset at 11. Reset leaves the two bank bytes
// below stack top 01FF.
const CLEARED_WORD = 0x10,
  RESET_BANK_LOW = 0x1fe,
  RESET_BANK_HIGH = 0x1ff;
const states = new WeakMap();
export function bootState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      clearedWord: lowPageWord(wram, CLEARED_WORD),
    },
  );
  states.set(wram, state);
  return state;
}
export function publishResetResidue(mem) {
  mem.write8(RESET_BANK_LOW, CODE_BANK);
  mem.write8(RESET_BANK_HIGH, CODE_BANK);
}
