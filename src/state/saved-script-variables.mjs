// Saved script words share the scene owner. Legacy byte offsets retain overlapping
// words and full address carry; the debug room names its two established words.
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
import { writeStateByte } from './objects.mjs';

const DEBUG_ROOM_UNLOCK = 0x18,
  DEBUG_RETURN_ROOM = 0x1a,
  WORD_BYTES = 2;
const states = new WeakMap();
export function savedScriptVariables(mem) {
  let state = states.get(mem);
  if (state) return state;
  const address = (offset) =>
    (WRAM_BASE + SCENE_ROOM_FIELDS.scriptVariables.base + offset) & LONG_MASK;
  state = {
    read(offset) {
      const at = address(offset);
      return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
    },
    write(offset, value) {
      const at = address(offset);
      mem.write8(at, value & BYTE_MASK);
      mem.write8((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
    },
    clearWords(count) {
      const start = SCENE_ROOM_FIELDS.scriptVariables.base;
      for (let offset = 0; offset < count * WORD_BYTES; offset++)
        writeStateByte(mem.wram, start + offset, 0);
    },
    get debugReturnRoom() {
      return state.read(DEBUG_RETURN_ROOM);
    },
    set debugReturnRoom(value) {
      state.write(DEBUG_RETURN_ROOM, value);
    },
    set debugRoomUnlocked(value) {
      state.write(DEBUG_ROOM_UNLOCK, value);
    },
  };
  states.set(mem, state);
  return state;
}
