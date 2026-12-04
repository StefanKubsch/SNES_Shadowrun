// Dynamic party addition inputs have named fields. Accesses through
// the caller's bank remain here until the remaining native adapters are removed.
import { objectWork } from './object-work.mjs';
import { ownedField } from './named-fields.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { serviceWords } from './service-words.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { PLAYER_OBJECT } from '../data/wram.mjs';
import { WORD_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
// The local at 6B is the addition's own word (service-words.mjs).
const ADDITION_FIELDS = { number: 0x0a, position: 0x0c },
  additionWords = serviceWords({ scratch: 0x6b });
const states = new WeakMap();
export function sceneAdditionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const address = (a, at) => ((dataBankOf(a) << WORD_BITS) + at) & LONG_MASK;
  state = Object.defineProperties(
    {
      setPlayer(a, slot) {
        a.mem.write16(address(a, PLAYER_OBJECT), slot & WORD_MASK);
      },
    },
    {
      kindArgument: ownedField(wram, objectWork, 'kind'),
      directionArgument: ownedField(wram, objectWork, 'script'),
      ...Object.fromEntries(
        Object.entries(ADDITION_FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      ...additionWords(wram),
    },
  );
  states.set(wram, state);
  return state;
}
