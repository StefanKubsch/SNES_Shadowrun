// Script queries and legacy variable offsets retain actual word/byte bus access.
// The variable byte offset remains a caller token until scripts use named fields.
import { FRONTEND_FIELDS } from './frontend.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { COMBAT_FIELDS } from './combat.mjs';
import { readGloveScreenWord } from './frame-jobs.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
const FIELDS = {
  held: FRONTEND_FIELDS.padHeld.base,
  pressed: FRONTEND_FIELDS.padPressed.base,
  player: SCENE_ROOM_FIELDS.playerObject.base,
  targetTag: COMBAT_FIELDS.gloveTarget.base,
  targetObject: COMBAT_FIELDS.gloveObject.base,
};
const states = new WeakMap();
export function scriptServiceState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const address = (offset) =>
    (WRAM_BASE + SCENE_ROOM_FIELDS.scriptVariables.base + offset) & LONG_MASK;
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
    {
      gloveX: { enumerable: true, get: () => readGloveScreenWord(mem, 'gloveX') },
      gloveY: { enumerable: true, get: () => readGloveScreenWord(mem, 'gloveY') },
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [
          name,
          {
            enumerable: true,
            get: () => dataBankWord(mem, at),
          },
        ]),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
