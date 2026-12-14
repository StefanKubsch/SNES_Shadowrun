// Interned presentation tile triples and their free/hash lists (81:8E57,
// 81:8FC2, 81:8FF0). The game selects cell depth and stack ordering.
import { tileStacksState } from '../platform/tile-stack-state.mjs';
import { sceneBuildingState } from '../state/scene-building.mjs';
import { TILE_FLIP_BITS, TILE_NAME_MASK } from '../constants/ppu.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const TILE_STACK_HASH_MASK = BYTE_MASK;

export function internStack(wram) {
  const tiles = tileStacksState(wram);
  const state = sceneBuildingState(wram);
  const first = tiles.first,
    second = tiles.second,
    third = tiles.third,
    sum = first + second,
    head = 2 * ((sum + third + (sum > WORD_MASK ? 1 : 0)) & TILE_STACK_HASH_MASK);
  for (let y = tiles.readHead(head); !(y & WORD_SIGN);) {
    // Equal when all three ids agree apart from one common flip; a second id of zero
    // on both sides ends the comparison.
    const flip = tiles.entry(y).first ^ first;
    state.scratch = flip;
    let equal = !(flip & ~TILE_FLIP_BITS & WORD_MASK);
    if (equal && tiles.entry(y).second | second) {
      equal = (tiles.entry(y).second ^ second) === flip;
      if (equal && tiles.entry(y).third | third) equal = (tiles.entry(y).third ^ third) === flip;
    }
    if (equal) {
      tiles.entry(y).uses = tiles.entry(y).uses + 1;
      return (y >>> 1) | flip;
    }
    y = tiles.entry(y).next;
  }
  const free = tiles.freeOffset,
    y = tiles.readFree(free);
  tiles.freeOffset = free - 2;
  tiles.entry(y).uses = 0;
  tiles.entry(y).previous = head | WORD_SIGN;
  tiles.entry(y).first = first;
  tiles.entry(y).second = second;
  tiles.entry(y).third = third;
  tiles.entry(y).next = tiles.readHead(head);
  tiles.writeHead(head, y);
  tiles.entry(tiles.entry(y).next).previous = y;
  return y >>> 1;
}
// Release the stack entry of a tile taken from the layer: an unused entry leaves its
// hash chain and returns to the free stack.
export function releaseTileStack(wram, tile) {
  const tiles = tileStacksState(wram);
  const entry = (tile & TILE_NAME_MASK) << 1,
    uses = (tiles.entry(entry).uses - 1) & WORD_MASK;
  tiles.entry(entry).uses = uses;
  if (!(uses & WORD_SIGN)) return;
  const free = (tiles.freeOffset + 2) & WORD_MASK;
  tiles.writeFree(free, entry);
  tiles.freeOffset = free;
  const next = tiles.entry(entry).next,
    previous = tiles.entry(entry).previous;
  // A chain head's previous word is its bucket offset | 8000.
  if (previous & WORD_SIGN) tiles.writeHead(previous - WORD_SIGN, next);
  else tiles.entry(previous).next = next;
  if (!(next & WORD_SIGN)) tiles.entry(next).previous = previous;
}
