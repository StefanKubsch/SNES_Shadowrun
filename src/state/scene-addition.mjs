// Dynamic party addition inputs have named fields. Accesses through
// the caller's bank remain here until the remaining native adapters are removed.
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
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
      setPlayer(a, slot) {
        a.mem.write16(address(a, PLAYER_OBJECT), slot & WORD_MASK);
      },
      runnerNumber(a, offset) {
        return a.mem.read16(address(a, RUNNER_OBJECT_NUMBERS + offset));
      },
    },
    {
      kindArgument: stateField(raw, OBJECT_WORK_FIELDS, objectWork, 'kind'),
      directionArgument: stateField(raw, OBJECT_WORK_FIELDS, objectWork, 'script'),
      ...Object.fromEntries(
        Object.entries(ADDITION_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
