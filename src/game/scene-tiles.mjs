import { tileStacksState, TILE_STACK_LAYOUT } from '../platform/tile-stack-state.mjs';
import { sceneTileCacheState, TILE_CACHE_LAYOUT } from '../state/scene-tile-cache.mjs';
// Compose scene tile stacks through a 64-entry least-recently-used cache.
// A missing four-tile stream loads its fixed 128-byte record. Compatibility
// cache/unpacking publications remain exact until presentation transport retires.
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { UNPACK_FIXED_7E, unpackLong } from '../system/unpack.mjs';
import { TILE_BANK } from '../data/tiles.mjs';
import { sceneTileSource } from '../content/scenes.mjs';
import { copySceneTile, overlaySceneTile } from '../platform/scene-tile-composition.mjs';
import {
  sendEmptySceneTile,
  sendSceneTile,
  startSceneTiles,
} from '../platform/scene-screen-video.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const NO_KEY = WORD_MASK,
  // More list steps than any word offset allows.
  CACHE_STEP_LIMIT = 0x8000;
// Tile id: bits 2-13 name the stream (its key), bits 0-1 its tile (a quarter of 32
// bytes), bits 10-13 the bank from 82; bit 14 flips it horizontally, bit 15
// vertically.
const STREAM_KEY_MASK = 0x3ffc,
  QUARTER_MASK = 3,
  QUARTER_SHIFT = 5,
  STREAM_BANK_SHIFT = 10;
const STACK_END = TILE_STACK_LAYOUT.lastOffset + 2;

// Empty the cache and link its entries in order (81:A1BC). The word before the keys,
// which the original sets to FFFF, is the link of the last entry: it ends the list.
function clearTileCache(wram) {
  const cache = sceneTileCacheState(wram);
  cache.head = 0;
  for (let x = TILE_CACHE_LAYOUT.lastOffset; x >= 0; x -= 2) {
    cache.entry(x).key = NO_KEY;
    cache.entry(x).next = x + 2;
  }
  cache.entry(-2).key = NO_KEY;
}
// Move the entry after DP 7E (negative: the head itself) to the front; DP 80 gets the
// data offset of the head (81:A243).
function moveCacheEntryToFront(wram) {
  const cache = sceneTileCacheState(wram);
  const previous = cache.previous;
  if (!(previous & WORD_SIGN)) {
    const entry = cache.entry(previous).next;
    cache.entry(previous).next = cache.entry(entry).next;
    cache.entry(entry).next = cache.head;
    cache.head = entry;
  }
  const head = cache.head,
    swapped = ((head & BYTE_MASK) << BYTE_BITS) | (head >>> BYTE_BITS);
  // The entry's byte offset in the list * 64: 128 data bytes per entry.
  cache.dataOffset = swapped >>> 2;
}
// The offset in TILE_CACHE_DATA of tile id (81:A1E1): the stream is found in the cache
// or unpacked into its last entry.
function findCachedTile(wram, mem, id) {
  const cache = sceneTileCacheState(wram);
  cache.key = id & STREAM_KEY_MASK;
  cache.quarter = (id & QUARTER_MASK) << QUARTER_SHIFT;
  cache.previous = NO_KEY;
  const key = cache.key;
  for (let entry = cache.head, steps = 0; ; steps++) {
    // A list without end (only from a damaged cache) loops forever in the original.
    if (steps > CACHE_STEP_LIMIT) taskStop('tile_cache_end_required');
    if (cache.entry(entry).key === key) {
      moveCacheEntryToFront(wram);
      return (cache.dataOffset + cache.quarter) & WORD_MASK;
    }
    const next = cache.entry(entry).next;
    if (next & WORD_SIGN) break;
    cache.previous = entry;
    entry = next;
  }
  // Not cached: the last entry moves to the front and takes the stream.
  moveCacheEntryToFront(wram);
  cache.entry(cache.head).key = key;
  const bank = TILE_BANK + (key >>> STREAM_BANK_SHIFT),
    source = sceneTileSource(mem, key),
    output = cache.output;
  unpackLong(mem, source, bank, output, UNPACK_FIXED_7E);
  return (cache.quarter + cache.dataOffset) & WORD_MASK;
}
// Resolve the cache before handing the tile's encoded planes to the platform.
function overlayStackTile(wram, mem, id) {
  const cache = sceneTileCacheState(wram);
  const offset = findCachedTile(wram, mem, id);
  overlaySceneTile(mem, cache, offset, id);
}

// Show the composed scene tiles (81:9AE6), a sequence, one step
// per stack entry.
export function* uploadSceneTilesSequence(h) {
  const { mem, wram, video } = sceneRuntime(h),
    cache = sceneTileCacheState(wram),
    stacks = tileStacksState(wram);
  yield () => {
    clearTileCache(wram);
    startSceneTiles(video);
  };
  for (let x = 0; x !== STACK_END; x = cache.stackOffset + 2) {
    cache.stackOffset = x;
    if (stacks.entry(x).uses & WORD_SIGN) {
      yield () => {
        sendEmptySceneTile(video);
      };
      continue;
    }
    yield () => {
      const first = stacks.entry(x).first,
        offset = findCachedTile(wram, mem, first);
      copySceneTile(mem, cache, offset, first);
      const second = stacks.entry(cache.stackOffset).second;
      if (second) {
        overlayStackTile(wram, mem, second);
        const third = stacks.entry(cache.stackOffset).third;
        if (third) overlayStackTile(wram, mem, third);
      }
      sendSceneTile(video, cache);
    };
  }
}
