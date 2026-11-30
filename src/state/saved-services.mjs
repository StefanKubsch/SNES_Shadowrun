// Saved-state caller arguments and the existing gameplay record/topic bus views.
// Accessor paths stay distinct from raw caller workspace. Record words retain
// their original width and unwrapped address; constructing a view performs no I/O.
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
const ARGUMENTS = { payment: 0, actor: 0, holder: 2, result: 0 };
const FLAG_OFFSET = 1,
  COUNT_OFFSET = 2,
  HOLDER_OFFSET = 3,
  VEST_RECORD = 0x381e;
const callers = new WeakMap();
export function savedServiceState(wram) {
  let state = callers.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(Object.entries(ARGUMENTS).map(([name, at]) => [name, scratchWord(raw, at)])),
  );
  callers.set(wram, state);
  return state;
}
const accessors = new WeakMap();
export function gameplayRecordState(a) {
  let state = accessors.get(a);
  if (state) return state;
  const records = new Map(),
    topicBase = WRAM_BASE + SCENE_ROOM_FIELDS.topics.base,
    flagBase = WRAM_BASE + SCENE_ROOM_FIELDS.topicFlags.base;
  const record = (id) => {
    let value = records.get(id);
    if (value) return value;
    const base = WRAM_BASE + id;
    value = Object.defineProperties(
      {},
      {
        tagAndFlags: { get: () => a.readWord(base) },
        flags: {
          get: () => a.read(base + FLAG_OFFSET),
          set(value) {
            a.write(base + FLAG_OFFSET, value);
          },
        },
        count: { get: () => a.read(base + COUNT_OFFSET) },
        holder: {
          get: () => a.readWord(base + HOLDER_OFFSET),
          set(value) {
            a.writeWord(base + HOLDER_OFFSET, value);
          },
        },
      },
    );
    records.set(id, value);
    return value;
  };
  state = {
    record,
    vest: record(VEST_RECORD),
    topics: {
      capacity: flagBase - topicBase,
      read: (index) => a.read(topicBase + index),
      write: (index, value) => a.write(topicBase + index, value),
      readFlag: (index) => a.read(flagBase + index),
      writeFlag: (index, value) => a.write(flagBase + index, value),
    },
  };
  accessors.set(a, state);
  return state;
}
