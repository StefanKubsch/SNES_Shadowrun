// Shared object draw order and graphics-slot chains. Caller-bank bus operations
// stay distinct from workspace operations; indices retain their original aliases.
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';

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
export const drawIndexField = (wram) =>
  scratchWord(workspaceMemory(wram), OBJECT_LIST_FIELDS.lastDraw);
