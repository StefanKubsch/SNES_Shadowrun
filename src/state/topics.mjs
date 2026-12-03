// Topic bytes and flags retain bus access, full index carry and adjacent aliases.
// The insertion argument and carried flags remain live shared caller bytes.
import { workspaceByte } from './workspace-words.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { workspaceMemory } from './workspace.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
export const TOPIC_END = BYTE_MASK,
  TOPIC_MARK = BYTE_MASK;
const SCRATCH = { argument: 0, shiftFlags: 0x23, nextFlags: 0x24 };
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
    Object.fromEntries(
      Object.entries(SCRATCH).map(([name, at]) => [name, workspaceByte(mem.wram, at)]),
    ),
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
