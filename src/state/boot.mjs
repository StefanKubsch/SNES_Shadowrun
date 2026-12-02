// Boot workspace and reset residue. The reset bytes are observable shared storage;
// hardware register initialization stays in the platform service.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { CODE_BANK } from '../constants/memory-map.mjs';
// Boot screens clear word 10; reset leaves the two bank bytes below stack top 01FF.
const CLEARED_WORD = 0x10,
  RESET_BANK_LOW = 0x1fe,
  RESET_BANK_HIGH = 0x1ff;
const states = new WeakMap();
export function bootState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    { clearedWord: workspaceWord(workspaceMemory(wram), CLEARED_WORD) },
  );
  states.set(wram, state);
  return state;
}
export function publishResetResidue(mem) {
  mem.write8(RESET_BANK_LOW, CODE_BANK);
  mem.write8(RESET_BANK_HIGH, CODE_BANK);
}
