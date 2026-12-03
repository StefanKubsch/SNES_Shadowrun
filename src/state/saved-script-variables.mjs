// Saved script words share the scene owner. Script byte offsets retain overlapping
// words and full address carry; the debug room names its two established words.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { ownedField } from './named-fields.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';

const DEBUG_ROOM_UNLOCK = 0x18,
  DEBUG_RETURN_ROOM = 0x1a;
const states = new WeakMap(),
  debugRooms = new WeakMap();
// The debug room's two established words, over the state store.
export function debugRoomVariables(wram) {
  let state = debugRooms.get(wram);
  if (state) return state;
  const word = (offset) => ownedField(wram, sceneRoomState, 'scriptVariables', offset / 2);
  state = Object.defineProperties(
    {},
    { debugReturnRoom: word(DEBUG_RETURN_ROOM), debugRoomUnlocked: word(DEBUG_ROOM_UNLOCK) },
  );
  debugRooms.set(wram, state);
  return state;
}
// The first count named words; a count past the field stops the task.
export function clearScriptVariableWords(wram, count) {
  const words = sceneRoomState(wram).scriptVariables;
  if (!(Number.isInteger(count) && count >= 0 && count <= words.length))
    taskStop('script_variable_count', { count });
  words.fill(0, 0, count);
}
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
    // The first count named words; the game start clears 32 of them.
    clearWords: (count) => clearScriptVariableWords(mem.wram, count),
  };
  states.set(mem, state);
  return state;
}
