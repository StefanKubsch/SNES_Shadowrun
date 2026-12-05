// Topic bytes and flags: a place in the list is the scene owner's byte; a place past it
// keeps the original's long access in bank 7E with full index carry, which reaches the
// neighbouring owners through the byte boundary (contract:original-index), or the bus
// once it leaves work RAM. The insertion argument and carried flags remain live shared
// caller bytes.
import { STATE_LAYOUT } from './state-layout.mjs';
import { argumentByte } from './object-work.mjs';
import { ownedByte } from './named-fields.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { readStateByte, writeStateByte } from './objects.mjs';
import { WRAM_BASE, wramOffsetOf } from '../constants/memory-map.mjs';
import { BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
export const TOPIC_END = BYTE_MASK,
  TOPIC_MARK = BYTE_MASK;
// The insertion argument is the low byte of the first caller argument; the carried
// flags are the two bytes of the scratch slot word at 23.
// A topic byte at a place of the list or the flags, through the given work RAM access
// for a place past the field.
function topicBytes(wram, name, past) {
  const { count } = SCENE_ROOM_FIELDS[name],
    base = STATE_LAYOUT.sceneRoom[name],
    inList = (index) => Number.isInteger(index) && index >= 0 && index < count;
  return {
    read: (index) => (inList(index) ? sceneRoomState(wram)[name][index] : past.read(base + index)),
    write(index, value) {
      if (inList(index)) sceneRoomState(wram)[name][index] = value & BYTE_MASK;
      else past.write(base + index, value);
    },
  };
}
const states = new WeakMap();
export function topicState(mem) {
  let state = states.get(mem);
  if (state) return state;
  // The long address in bank 7E carries into bank 7F and wraps at the end of bank FF.
  const past = {
      read(at) {
        const address = (WRAM_BASE + at) & LONG_MASK,
          offset = wramOffsetOf(address);
        return offset >= 0 ? readStateByte(mem.wram, offset) : mem.read8(address);
      },
      write(at, value) {
        const address = (WRAM_BASE + at) & LONG_MASK,
          offset = wramOffsetOf(address);
        if (offset >= 0) writeStateByte(mem.wram, offset, value & BYTE_MASK);
        else mem.write8(address, value);
      },
    },
    topics = topicBytes(mem.wram, 'topics', past),
    flags = topicBytes(mem.wram, 'topicFlags', past);
  state = Object.defineProperties(
    { read: topics.read, write: topics.write, readFlag: flags.read, writeFlag: flags.write },
    {
      argument: argumentByte(mem.wram, 0, 0),
      shiftFlags: ownedByte(mem.wram, scratchSlots, 'run23', 0, 0),
      nextFlags: ownedByte(mem.wram, scratchSlots, 'run23', 0, 1),
    },
  );
  states.set(mem, state);
  return state;
}
// Dialog consumers keep the unwrapped state-buffer path past the list, without bus
// callbacks.
const dialogs = new WeakMap();
export function dialogTopics(wram) {
  let state = dialogs.get(wram);
  if (state) return state;
  const past = {
      read: (at) => readStateByte(wram, at),
      write: (at, value) => writeStateByte(wram, at, value & BYTE_MASK),
    },
    topics = topicBytes(wram, 'topics', past),
    flags = topicBytes(wram, 'topicFlags', past);
  state = { read: topics.read, write: topics.write, readFlag: flags.read, writeFlag: flags.write };
  dialogs.set(wram, state);
  return state;
}
