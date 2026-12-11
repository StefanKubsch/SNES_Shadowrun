// Tile stream cache and composition workspace. The cache lives in the collision
// owner's storage until the room builds its grid (collision.mjs, tileCacheWord);
// the composed tile is the scene owner's tileCompose bytes.
import * as W from '../data/wram.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { tileCacheByte, tileCacheWord, setTileCacheWord } from './collision.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
export const TILE_CACHE_LAYOUT = Object.freeze({ lastOffset: W.TILE_CACHE_LAST });
// The cache lookup words (7A to 81) are the cache's own (service-words.mjs); the
// stack offset at 26 is shared with the room placement (docs/ROOM-ENTRY-LIFT.md).
const CACHE_FIELDS = { stackOffset: 0x26 },
  cacheWords = serviceWords({ key: 0x7a, head: 0x7c, previous: 0x7e, dataOffset: 0x80 });
const states = new WeakMap();
export function sceneTileCacheState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const entries = new Map();
  // A cache table word at an entry's byte offset, resolved at each access.
  const cacheWord = (table, offset) => ({
    enumerable: true,
    get: () => tileCacheWord(wram, table, offset),
    set: (value) => setTileCacheWord(wram, table, offset, value),
  });
  const composed = () => sceneRoomState(wram).tileCompose,
    composedAt = (offset, size) => {
      if (!Number.isInteger(offset) || offset < 0 || offset + size > composed().length)
        taskStop('state_index_open', { name: 'tileCompose', index: offset });
      return composed();
    };
  state = Object.defineProperties(
    {
      entry(offset) {
        let entry = entries.get(offset);
        if (!entry) {
          entry = Object.defineProperties(
            {},
            {
              key: cacheWord('keys', offset),
              next: cacheWord('links', offset),
            },
          );
          entries.set(offset, entry);
        }
        return entry;
      },
      readData: (offset, size) =>
        size === 1 ? tileCacheByte(wram, 'data', offset) : tileCacheWord(wram, 'data', offset),
      readComposed(offset, size) {
        const bytes = composedAt(offset, size);
        return size === 1 ? bytes[offset] : bytes[offset] | (bytes[offset + 1] << BYTE_BITS);
      },
      writeComposed(offset, value, size) {
        const bytes = composedAt(offset, size);
        bytes[offset] = value & BYTE_MASK;
        if (size === 2) bytes[offset + 1] = value >>> BYTE_BITS;
      },
    },
    {
      ...Object.fromEntries(
        Object.entries(CACHE_FIELDS).map(([name, at]) => [name, scratchSlotField(wram, at)]),
      ),
      ...cacheWords(wram),
      quarter: ownedField(wram, sceneRoomState, 'tileQuarter'),
      output: { get: () => (state.dataOffset + W.TILE_CACHE_DATA) & WORD_MASK },
    },
  );
  states.set(wram, state);
  return state;
}
