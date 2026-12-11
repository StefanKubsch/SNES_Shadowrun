// Saved script words share the scene owner. A script's even byte offset in the field is
// the named word; an odd offset or one past the field keeps the original's long access
// in bank 7E with full address carry, which reaches the overlapping words and the
// neighbouring owners through the byte boundary (contract:original-index), or the bus
// once it leaves work RAM. The debug room names its two established words.
import { STATE_LAYOUT } from './state-layout.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { ownedField } from './named-fields.mjs';
import { readStateByte, writeStateByte } from './objects.mjs';
import { WRAM_BASE, wramOffsetOf } from '../constants/memory-map.mjs';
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
  const { count } = SCENE_ROOM_FIELDS.scriptVariables,
    base = STATE_LAYOUT.sceneRoom.scriptVariables,
    named = (offset) =>
      Number.isInteger(offset) && offset >= 0 && !(offset & 1) && offset < count * 2,
    address = (offset) => (WRAM_BASE + base + offset) & LONG_MASK;
  const readByte = (at) => {
      const offset = wramOffsetOf(at);
      return offset >= 0 ? readStateByte(mem.wram, offset) : mem.read8(at);
    },
    writeByte = (at, value) => {
      const offset = wramOffsetOf(at);
      if (offset >= 0) writeStateByte(mem.wram, offset, value);
      else mem.write8(at, value);
    };
  state = {
    read(offset) {
      if (named(offset)) return sceneRoomState(mem.wram).scriptVariables[offset / 2];
      const at = address(offset);
      return readByte(at) | (readByte((at + 1) & LONG_MASK) << BYTE_BITS);
    },
    write(offset, value) {
      if (named(offset)) {
        sceneRoomState(mem.wram).scriptVariables[offset / 2] = value;
        return;
      }
      const at = address(offset);
      writeByte(at, value & BYTE_MASK);
      writeByte((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
    },
    // The first count named words; the game start clears 32 of them.
    clearWords: (count) => clearScriptVariableWords(mem.wram, count),
  };
  states.set(mem, state);
  return state;
}
