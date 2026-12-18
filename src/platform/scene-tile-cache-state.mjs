// Tile stream cache and composition workspace. The cache lives in the collision
// owner's storage until the room builds its grid; the platform owns the composed
// tile and quarter cursor. Both uses keep one live storage through the byte boundary.
import { sceneTileWork } from './scene-tile-work.mjs';
import { ownedField } from '../state/named-fields.mjs';
import { scratchSlotField } from '../state/scratch-slots.mjs';
import { serviceWords } from '../state/service-words.mjs';
import { collisionByte, setCollisionByte } from '../state/collision.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
export const TILE_CACHE_LAYOUT = Object.freeze({
  lastOffset: 0x7e,
  links: 0xdea8,
  keys: 0xdf28,
  data: 0xdfa8,
});
// The scene build's tile stream cache uses the collision owner's storage
// before the room builds its collision grid: one link word per entry from the static
// box end on, one key word per entry, then 128 data bytes per entry over the heads,
// boxes and nodes. One owner holds both uses in turn; the grid build replaces the
// cache. A tile cache byte outside the owner's fields stops the task.
function storageByte(wram, at) {
  const value = collisionByte(wram, at);
  return value ?? taskStop('state_index_open', { name: 'tileCache', index: at });
}
function setStorageByte(wram, at, value) {
  if (!setCollisionByte(wram, at, value))
    taskStop('state_index_open', { name: 'tileCache', index: at });
}
// A byte of a tile cache table (links, keys or data) at a byte offset.
const tileCacheByte = (wram, table, offset) => storageByte(wram, TILE_CACHE_LAYOUT[table] + offset);
const setTileCacheByte = (wram, table, offset, value) =>
  setStorageByte(wram, TILE_CACHE_LAYOUT[table] + offset, value & BYTE_MASK);
const tileCacheWord = (wram, table, offset) =>
  tileCacheByte(wram, table, offset) | (tileCacheByte(wram, table, offset + 1) << BYTE_BITS);
function setTileCacheWord(wram, table, offset, value) {
  setTileCacheByte(wram, table, offset, value);
  setTileCacheByte(wram, table, offset + 1, value >>> BYTE_BITS);
}

// The cache lookup words (7A to 81) are the cache's own (service-words.mjs); the
// stack offset at 26 is shared with the room placement.
const CACHE_FIELDS = { stackOffset: 0x26 },
  CACHE_WORDS = { key: 0x7a, head: 0x7c, previous: 0x7e, dataOffset: 0x80 },
  cacheWords = serviceWords(CACHE_WORDS);
// One cache entry's key and link words at its byte offset, resolved at each access.
// The accessors are shared on the prototype, as for the tile stacks
// (tile-stack-state.mjs): per-entry closures left the accesses polymorphic.
class TileCacheEntry {
  constructor(wram, offset) {
    this.wram = wram;
    this.offset = offset;
  }
  get key() {
    return tileCacheWord(this.wram, 'keys', this.offset);
  }
  set key(value) {
    setTileCacheWord(this.wram, 'keys', this.offset, value);
  }
  get next() {
    return tileCacheWord(this.wram, 'links', this.offset);
  }
  set next(value) {
    setTileCacheWord(this.wram, 'links', this.offset, value);
  }
}
const states = new WeakMap();
export function sceneTileCacheState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const entries = new Map();
  const composed = () => sceneTileWork(wram).tileCompose,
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
          entry = new TileCacheEntry(wram, offset);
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
      quarter: ownedField(wram, sceneTileWork, 'tileQuarter'),
      output: { get: () => (state.dataOffset + TILE_CACHE_LAYOUT.data) & WORD_MASK },
    },
  );
  states.set(wram, state);
  return state;
}
