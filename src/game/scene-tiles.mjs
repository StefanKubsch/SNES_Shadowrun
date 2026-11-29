import { tileStacksState, TILE_STACK_LAYOUT } from '../state/tile-stacks.mjs';
import { sceneTileCacheState, TILE_CACHE_LAYOUT } from '../state/scene-tile-cache.mjs';
// The scene tiles (lifted from 81:9AE6 with 81:A1BC, 81:A1E1, 81:A243 and 81:9490;
// register-level version in proof/system/main-scene-graphics.mjs).
//
// The scene load leaves a tile stack per BG tile (src/data/wram.mjs, TILE_STACK_*): a
// use count (negative: empty) and up to three tile ids drawn over each other. Each
// tile id names a 128-byte stream of four tiles (src/data/tiles.mjs) and may be flipped.
// The upload composes every stack entry and writes it to VRAM from word address 1000.
// Streams are kept in a cache of 64 entries, most recently used first; a missing
// stream is unpacked into the least recently used entry.
//
// The streams are unpacked with the lifted unpacker (80:9E7E, src/system/unpack.mjs),
// which leaves its direct page state as the original. The direct page words of the original (the cache
// key 7A, the cache head 7C, the entry before the one found 7E, the found entry's data
// offset 80 and the stack entry 26) and the quarter offset 0D16 are written as in the
// original.
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { UNPACK_FIXED_7E, unpackLong } from '../system/unpack.mjs';
import { TILE_BANK, TILE_TABLE } from '../data/tiles.mjs';
import { PLANE_PAIR_BYTES, TILE_H_FLIP, VMAINC_INCREMENT_AFTER_HIGH } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const LONG_MASK = 0xffffff,
  NO_KEY = WORD_MASK,
  // More list steps than any word offset allows.
  CACHE_STEP_LIMIT = 0x8000;
// Tile id: bits 2-13 name the stream (its key), bits 0-1 its tile (a quarter of 32
// bytes), bits 10-13 the bank from 82; bit 14 flips it horizontally, bit 15
// vertically.
const STREAM_KEY_MASK = 0x3ffc,
  QUARTER_MASK = 3,
  QUARTER_SHIFT = 5,
  STREAM_BANK_SHIFT = 10;
// Bit reversal table 81:A017 for horizontally flipped tiles.
const BIT_REVERSE = 0x81a017;
// A 4-bit tile of 32 bytes, plane by plane, eight bytes (rows) per plane.
const PLANE_BYTES = 8,
  TILE_PLANES = 4,
  TILE_BYTES = 32,
  TILE_WORDS = TILE_BYTES / 2,
  PLANE_PAIRS = 2,
  ROW_MASK = PLANE_BYTES - 1,
  // An unused stack entry uploads a tile of zero words.
  EMPTY_TILE = new Array(TILE_WORDS).fill(0);
const SCENE_TILES_VRAM = 0x1000,
  STACK_END = TILE_STACK_LAYOUT.lastOffset + 2;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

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
    source = readWord(mem, TILE_TABLE + (key >>> 1)),
    output = cache.output;
  unpackLong(mem, source, bank, output, UNPACK_FIXED_7E);
  return (cache.quarter + cache.dataOffset) & WORD_MASK;
}
// The tile's rows as stored: a horizontally flipped tile reverses each byte, a
// vertically flipped one takes the rows bottom up (in pairs, swapped, without the
// horizontal flip).
function tileUnits(mem, cache, at, id) {
  const horizontal = (id & TILE_H_FLIP) !== 0,
    vertical = (id & WORD_SIGN) !== 0,
    size = horizontal ? 1 : 2,
    units = [];
  for (let offset = 0; offset < TILE_BYTES; offset += size) {
    let value = cache.readData(at + offset, size);
    if (horizontal) value = mem.read8(BIT_REVERSE + value);
    else if (vertical) value = ((value & BYTE_MASK) << BYTE_BITS) | (value >>> BYTE_BITS);
    const row = offset & ROW_MASK,
      to = (offset & ~ROW_MASK) + (vertical ? PLANE_BYTES - size - row : row);
    units.push([to, value, size]);
  }
  return units;
}
// Overlay tile id on the composed tile: its pixels replace the planes below (81:9490).
function overlayStackTile(wram, mem, id) {
  const cache = sceneTileCacheState(wram);
  const offset = findCachedTile(wram, mem, id),
    units = tileUnits(mem, cache, offset, id),
    size = units[0][2],
    perPlane = PLANE_BYTES / size;
  for (let row = 0; row < perPlane; row++) {
    const layers = Array.from({ length: TILE_PLANES }, (_, p) => units[p * perPlane + row]),
      to = layers[0][0],
      mask = layers.reduce((bits, [, value]) => bits | value, 0);
    for (let p = 0; p < TILE_PLANES; p++) {
      const at = to + p * PLANE_BYTES;
      cache.writeComposed(at, cache.readComposed(at, size) & ~mask, size);
    }
    for (let p = 0; p < TILE_PLANES; p++) {
      const at = to + p * PLANE_BYTES;
      cache.writeComposed(at, cache.readComposed(at, size) | layers[p][1], size);
    }
  }
}

// Upload the scene tiles to VRAM from word address 1000 (81:9AE6), a sequence, one step
// per stack entry.
export function* uploadSceneTilesSequence(h) {
  const { mem, wram, video } = sceneRuntime(h),
    cache = sceneTileCacheState(wram),
    stacks = tileStacksState(wram);
  yield () => {
    clearTileCache(wram);
    video.setVramIncrement(VMAINC_INCREMENT_AFTER_HIGH, 2);
    video.setVramAddress(SCENE_TILES_VRAM);
  };
  for (let x = 0; x !== STACK_END; x = cache.stackOffset + 2) {
    cache.stackOffset = x;
    if (stacks.entry(x).uses & WORD_SIGN) {
      yield () => {
        video.writeVramWords(EMPTY_TILE);
      };
      continue;
    }
    yield () => {
      const first = stacks.entry(x).first,
        offset = findCachedTile(wram, mem, first);
      for (const [to, value, size] of tileUnits(mem, cache, offset, first))
        cache.writeComposed(to, value, size);
      const second = stacks.entry(cache.stackOffset).second;
      if (second) {
        overlayStackTile(wram, mem, second);
        const third = stacks.entry(cache.stackOffset).third;
        if (third) overlayStackTile(wram, mem, third);
      }
      // Two plane pairs, each row as the low and the high byte of a VRAM word.
      for (let pair = 0; pair < PLANE_PAIRS; pair++)
        for (let row = 0; row < PLANE_BYTES; row++) {
          const at = pair * PLANE_PAIR_BYTES + row;
          video.writeVramBytes(cache.readComposed(at, 1), cache.readComposed(at + PLANE_BYTES, 1));
        }
    };
  }
}
