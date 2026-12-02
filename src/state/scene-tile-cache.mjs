// Tile stream cache and composition workspace. Keys and links retain their
// adjacent-entry aliases; data reads stay unwrapped while unpack output wraps.
import * as W from '../data/wram.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { readStateByte, writeStateByte } from './objects.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
export const TILE_CACHE_LAYOUT = Object.freeze({ lastOffset: W.TILE_CACHE_LAST });
const CACHE_FIELDS = { key: 0x7a, head: 0x7c, previous: 0x7e, dataOffset: 0x80, stackOffset: 0x26 };
const states = new WeakMap();
export function sceneTileCacheState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    entries = new Map(),
    read = (at, size) => (size === 1 ? readStateByte(wram, at) : raw.read16Bank0(at)),
    write = (at, value, size) => {
      if (size === 1) writeStateByte(wram, at, value);
      else raw.write16Bank0(at, value);
    };
  state = Object.defineProperties(
    {
      entry(offset) {
        let entry = entries.get(offset);
        if (!entry) {
          entry = Object.defineProperties(
            {},
            {
              key: workspaceWord(raw, W.TILE_CACHE_KEYS + offset),
              next: workspaceWord(raw, W.TILE_CACHE_NEXT + offset),
            },
          );
          entries.set(offset, entry);
        }
        return entry;
      },
      readData: (offset, size) => read(W.TILE_CACHE_DATA + offset, size),
      readComposed: (offset, size) => read(W.TILE_COMPOSE + offset, size),
      writeComposed: (offset, value, size) => write(W.TILE_COMPOSE + offset, value, size),
    },
    {
      ...Object.fromEntries(
        Object.entries(CACHE_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      quarter: stateField(raw, SCENE_ROOM_FIELDS, sceneRoomState, 'tileQuarter'),
      output: { get: () => (state.dataOffset + W.TILE_CACHE_DATA) & WORD_MASK },
    },
  );
  states.set(wram, state);
  return state;
}
