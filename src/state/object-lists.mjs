// Shared object draw order and graphics-slot chains. Caller-bank bus operations
// stay distinct from workspace operations; indices retain their original aliases.
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { stateField } from './named-fields.mjs';

// Room draw order, tile chains and picture jobs share the Matrix overlay owner.
// Resolve complete named words directly. Odd, split and out-of-span aliases keep
// the compatibility byte path; callers retain their own access-time guards.
const matrixWords = [],
  wordFields = new WeakMap();
for (const [name, { base, count, bytes, stride }] of Object.entries(MATRIX_FIELDS))
  if (bytes === 2)
    for (let index = 0; index < count; index++)
      matrixWords[base + index * stride] = { name, index };
export function objectListWordField(wram, at) {
  let fields = wordFields.get(wram);
  if (!fields) wordFields.set(wram, (fields = new Map()));
  let field = fields.get(at);
  if (!field) {
    const location = matrixWords[at],
      raw = workspaceMemory(wram);
    field = location
      ? stateField(raw, MATRIX_FIELDS, matrixState, location.name, location.index)
      : scratchWord(raw, at);
    fields.set(at, field);
  }
  return field;
}

export const OBJECT_LIST_FIELDS = Object.freeze({
  draw: W.DRAW_LIST,
  lastDraw: W.DRAW_LIST_INDEX,
  nextTile: W.VRAM_SLOT_NEXT,
  freeCount: W.VRAM_SLOT_COUNT,
  freeHead: W.VRAM_SLOT_FREE_LIST,
});
const address = (services, base, offset = 0) =>
  ((dataBankOf(services) << WORD_BITS) + base + offset) & LONG_MASK;
export const readBankListWord = (mem, services, base, offset = 0) =>
  mem.read16(address(services, base, offset));
export const writeBankListWord = (mem, services, base, offset, value) =>
  mem.write16(address(services, base, offset), value);
export function readBankDrawBytes(mem, services, offset) {
  const at = address(services, OBJECT_LIST_FIELDS.draw, offset);
  return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}
export const drawIndexField = (wram) => objectListWordField(wram, OBJECT_LIST_FIELDS.lastDraw);
