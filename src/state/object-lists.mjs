// Shared object draw order and graphics-slot chains. Caller-bank operations resolve
// the caller's data bank at each access; indices retain their original aliases.
import { STATE_LAYOUT } from './state-layout.mjs';
import { readStateWord, writeStateWord } from './objects.mjs';
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { wramOffsetOf } from '../constants/memory-map.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { ownedField } from './named-fields.mjs';

// Room draw order, tile chains and picture jobs share the Matrix overlay owner.
// Resolve complete named words directly. An odd or out-of-span entry, which only a
// damaged index reaches (no golden trace does), reads and writes the two bytes the
// original's absolute access reaches through the byte boundary, over whichever owners
// hold them (contract:original-index); callers retain their own access-time guards.
const boundaryWord = (wram, at) => ({
  enumerable: true,
  get: () => readStateWord(wram, at),
  set: (value) => writeStateWord(wram, at, value),
});
const matrixWords = [],
  wordFields = new WeakMap();
for (const [name, { count, bytes, stride }] of Object.entries(MATRIX_FIELDS))
  if (bytes === 2)
    for (let index = 0, base = STATE_LAYOUT.matrix[name]; index < count; index++)
      matrixWords[base + index * stride] = { name, index };
export function objectListWordField(wram, at) {
  let fields = wordFields.get(wram);
  if (!fields) wordFields.set(wram, (fields = new Map()));
  let field = fields.get(at);
  if (!field) {
    const location = matrixWords[at];
    field = location
      ? ownedField(wram, matrixState, location.name, location.index)
      : boundaryWord(wram, at);
    fields.set(at, field);
  }
  return field;
}

export const OBJECT_LIST_FIELDS = Object.freeze({
  draw: W.DRAW_LIST,
  lastDraw: W.DRAW_LIST_INDEX,
  nextTile: W.TILE_SLOT_NEXT,
  freeCount: W.TILE_SLOT_COUNT,
  freeHead: W.TILE_SLOT_FREE_LIST,
});
const address = (services, base, offset = 0) =>
  ((dataBankOf(services) << WORD_BITS) + base + offset) & LONG_MASK;
// A list word the caller's data bank maps onto work RAM (bank 7E/7F or a low mirror;
// the data bank of live callers is 80) is the named list word there. Only a word that
// leaves work RAM (an index carried past the mirror or into ROM) stays a bus access,
// as the original reaches it (contract:original-index).
function bankListField(mem, at) {
  const low = wramOffsetOf(at);
  return low >= 0 && wramOffsetOf((at + 1) & LONG_MASK) === low + 1
    ? objectListWordField(mem.wram, low)
    : null;
}
export function readBankListWord(mem, services, base, offset = 0) {
  const at = address(services, base, offset),
    field = bankListField(mem, at);
  return field ? field.get() : mem.read16(at);
}
export function writeBankListWord(mem, services, base, offset, value) {
  const at = address(services, base, offset),
    field = bankListField(mem, at);
  if (field) field.set(value);
  else mem.write16(at, value);
}
// Two byte reads: the high byte's address carries into the next bank.
export function readBankDrawBytes(mem, services, offset) {
  const at = address(services, OBJECT_LIST_FIELDS.draw, offset),
    field = bankListField(mem, at);
  return field ? field.get() : mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}
export const drawIndexField = (wram) => objectListWordField(wram, OBJECT_LIST_FIELDS.lastDraw);

// Entries are addressed by their byte offset (twice the entry number), as every
// caller computes it. Checked readers stop before a word leaves the low-RAM mirror;
// unchecked readers keep the original access past it.
const LOW_MIRROR_END = 0x2000;
export const drawEntryInLowMirror = (offset, shift = 0) =>
  OBJECT_LIST_FIELDS.draw + shift + offset + 1 < LOW_MIRROR_END;
export const tileEntryInLowMirror = (base, index) => base + index + 1 < LOW_MIRROR_END;

// The shared object draw order. Workspace methods read and write the word through
// the state buffer (the original's bank-0 direct page and absolute accesses);
// bank methods address the caller's actual data bank anew at each access (long
// and data-bank accesses): a word in work RAM is the named list word, and a damaged
// index past it reaches whatever that bank maps there.
const drawLists = new WeakMap();
export function objectDrawList(wram) {
  let list = drawLists.get(wram);
  if (list) return list;
  const at = (offset, shift = 0) => OBJECT_LIST_FIELDS.draw + shift + offset;
  list = Object.defineProperties(
    {
      read: (offset, shift = 0) => objectListWordField(wram, at(offset, shift)).get(),
      write: (offset, value) => objectListWordField(wram, at(offset)).set(value),
      readBank: (mem, services, offset) =>
        readBankListWord(mem, services, OBJECT_LIST_FIELDS.draw, offset),
      // Two byte reads: the high byte's address carries into the next bank.
      readBankBytes: (mem, services, offset) => readBankDrawBytes(mem, services, offset),
      writeBank: (mem, services, offset, value) =>
        writeBankListWord(mem, services, OBJECT_LIST_FIELDS.draw, offset, value),
    },
    { lastIndex: drawIndexField(wram) },
  );
  drawLists.set(wram, list);
  return list;
}

// The graphics-slot chains: each object's chain and the free list share one
// next-slot table; the free count and head follow the object work arguments.
// Bank methods resolve the caller's data bank at each access like the draw list.
export const objectTileChain = Object.freeze({
  readBank: (mem, services, offset) =>
    readBankListWord(mem, services, OBJECT_LIST_FIELDS.nextTile, offset),
  writeBank: (mem, services, offset, value) =>
    writeBankListWord(mem, services, OBJECT_LIST_FIELDS.nextTile, offset, value),
});
