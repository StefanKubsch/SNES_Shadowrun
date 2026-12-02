// Saved-state caller arguments and the existing gameplay record/topic bus views.
// Accessor paths stay distinct from raw caller workspace. Record words retain
// their original width and unwrapped address; constructing a view performs no I/O.
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { actorRecordField } from './actor-record-schema.mjs';
const ARGUMENTS = { payment: 0, actor: 0, holder: 2, result: 0 };
const VEST_RECORD = 0x381e;
const callers = new WeakMap();
export function savedServiceState(wram) {
  let state = callers.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(ARGUMENTS).map(([name, at]) => [name, workspaceWord(raw, at)]),
    ),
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
    const base = WRAM_BASE + id,
      byte = (offset) => ({
        get: () => a.read(base + offset),
        set: (value) => a.write(base + offset, value),
      }),
      word = (offset) => ({
        get: () => a.readWord(base + offset),
        set: (value) => a.writeWord(base + offset, value),
      }),
      field = (name) => actorRecordField(name, byte, word);
    value = Object.defineProperties(
      {},
      {
        tagAndFlags: { get: field('tagAndFlags').get },
        flags: field('flags'),
        count: { get: field('count').get },
        holder: field('holder'),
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
