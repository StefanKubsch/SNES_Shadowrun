// Dynamic party addition arguments share creation/turn workspace. Accesses through
// the caller's bank remain here until the remaining native adapters are removed.
import { objectCreationState } from './object-creation.mjs';
import { objectActionState } from './object-actions.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { PLAYER_OBJECT } from '../data/wram.mjs';
import { RUNNER_OBJECT_NUMBERS } from '../data/runners.mjs';
import { WORD_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
const ADDITION_FIELDS = { number: 0x0a, position: 0x0c, scratch: 0x6b };
const states = new WeakMap();
export function sceneAdditionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    address = (a, at) => ((dataBankOf(a) << WORD_BITS) + at) & LONG_MASK;
  state = Object.defineProperties(
    {
      creation: objectCreationState(wram),
      action: objectActionState(wram),
      setPlayer(a, slot) {
        a.mem.write16(address(a, PLAYER_OBJECT), slot & WORD_MASK);
      },
      runnerNumber(a, offset) {
        return a.mem.read16(address(a, RUNNER_OBJECT_NUMBERS + offset));
      },
    },
    Object.fromEntries(
      Object.entries(ADDITION_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
