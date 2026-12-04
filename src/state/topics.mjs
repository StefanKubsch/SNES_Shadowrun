// Topic bytes and flags retain bus access, full index carry and adjacent aliases.
// The insertion argument and carried flags remain live shared caller bytes.
import { argumentByte } from './object-work.mjs';
import { ownedByte } from './named-fields.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { workspaceMemory } from './workspace.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
export const TOPIC_END = BYTE_MASK,
  TOPIC_MARK = BYTE_MASK;
// The insertion argument is the low byte of the first caller argument; the carried
// flags are the two bytes of the scratch slot word at 23.
const states = new WeakMap();
export function topicState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const address = (name, index) => (WRAM_BASE + SCENE_ROOM_FIELDS[name].base + index) & LONG_MASK;
  state = Object.defineProperties(
    {
      read: (index) => mem.read8(address('topics', index)),
      write: (index, value) => mem.write8(address('topics', index), value),
      readFlag: (index) => mem.read8(address('topicFlags', index)),
      writeFlag: (index, value) => mem.write8(address('topicFlags', index), value),
    },
    {
      argument: argumentByte(mem.wram, 0, 0),
      shiftFlags: ownedByte(mem.wram, scratchSlots, 'run23', 0, 0),
      nextFlags: ownedByte(mem.wram, scratchSlots, 'run23', 0, 1),
    },
  );
  states.set(mem, state);
  return state;
}
// Dialog consumers retain their unwrapped state-buffer path without bus callbacks.
const dialogs = new WeakMap();
export function dialogTopics(wram) {
  let state = dialogs.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    address = (name, index) => WRAM_BASE + SCENE_ROOM_FIELDS[name].base + index;
  state = {
    read: (index) => raw.read8(address('topics', index)),
    write: (index, value) => raw.write8(address('topics', index), value),
    readFlag: (index) => raw.read8(address('topicFlags', index)),
    writeFlag: (index, value) => raw.write8(address('topicFlags', index), value),
  };
  dialogs.set(wram, state);
  return state;
}
