// Dynamic party addition inputs have named fields. The player object is set through
// the caller's data bank, as the original: a bank that maps it (7E or a low mirror,
// as for every live caller) sets the scene owner's player object; any other bank
// keeps the bus write the original makes there.
import { argumentWord, objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { ownedField } from './named-fields.mjs';
import { serviceWords } from './service-words.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { PLAYER_OBJECT } from '../data/wram.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { wramOffsetOf } from '../constants/memory-map.mjs';
import { WORD_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
// The local at 6B is the addition's own word (service-words.mjs).
// The number is the sixth caller argument, the position the scratch slot word at 0C.
const NUMBER_ARGUMENT = 5,
  POSITION_SLOT = 0x0c,
  additionWords = serviceWords({ scratch: 0x6b });
const states = new WeakMap();
export function sceneAdditionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const address = (a, at) => ((dataBankOf(a) << WORD_BITS) + at) & LONG_MASK;
  state = Object.defineProperties(
    {
      setPlayer(a, slot) {
        const at = address(a, PLAYER_OBJECT);
        if (wramOffsetOf(at) === PLAYER_OBJECT) sceneRoomState(wram).playerObject[0] = slot;
        else a.mem.write16(at, slot & WORD_MASK);
      },
    },
    {
      kindArgument: ownedField(wram, objectWork, 'kind'),
      directionArgument: ownedField(wram, objectWork, 'script'),
      number: argumentWord(wram, NUMBER_ARGUMENT),
      position: scratchSlotField(wram, POSITION_SLOT),
      ...additionWords(wram),
    },
  );
  states.set(wram, state);
  return state;
}
