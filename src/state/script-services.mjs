// Script queries and legacy variable offsets retain actual word/byte bus access.
// The variable byte offset remains a caller token until scripts use named fields.
import * as W from '../data/wram.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
const FIELDS = {
  held: W.PAD_HELD,
  pressed: W.PAD_PRESSED,
  player: W.PLAYER_OBJECT,
  gloveX: W.GLOVE_SCREEN_X,
  gloveY: W.GLOVE_SCREEN_Y,
  targetTag: W.GLOVE_TARGET_TAG,
  targetObject: W.GLOVE_TARGET_OBJECT,
};
const states = new WeakMap();
export function scriptServiceState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const address = (offset) => (W.WRAM + W.SCRIPT_VARIABLES + offset) & LONG_MASK;
  state = Object.defineProperties(
    {
      readVariable(offset) {
        const at = address(offset);
        return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
      },
      writeVariable(offset, value) {
        const at = address(offset);
        mem.write8(at, value & BYTE_MASK);
        mem.write8((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
      },
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, at]) => [
        name,
        {
          enumerable: true,
          get: () => dataBankWord(mem, at),
        },
      ]),
    ),
  );
  states.set(mem, state);
  return state;
}
