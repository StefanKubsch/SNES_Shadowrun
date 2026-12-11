// Animation queries by directions reference (actions.mjs); exceptional reads stay lazy.
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import {
  actionByte,
  directionsAddress as addressOf,
  directionsRecord as loaded,
} from './actions.mjs';
export const FRAME_BANK = 0x8c;
const DIRECTION_BYTES = 8,
  FRAME_BANK_BASE = FRAME_BANK << WORD_BITS;
const word = (mem, address) =>
  mem.read8(address & LONG_MASK) | (mem.read8((address + 1) & LONG_MASK) << BYTE_BITS);
const cursor = (mem, reference) => FRAME_BANK_BASE + addressOf(mem, reference);
export const animationDirection = (mem, reference, index) =>
  loaded(mem, reference)?.offsets[index] ?? actionByte(mem, addressOf(mem, reference), index);
export const firstAnimationFrame = (mem, reference, index) =>
  loaded(mem, reference)?.offsets[index] ?? word(mem, cursor(mem, reference) + index) & BYTE_MASK;
export function animationPicture(mem, reference, offset) {
  const record = loaded(mem, reference);
  if (record && offset >= 0 && offset % 2 === 0) {
    if (offset < DIRECTION_BYTES)
      return record.offsets[offset] | (record.offsets[offset + 1] << BYTE_BITS);
    const frame = record.frames[(offset - DIRECTION_BYTES) / 2];
    if (frame !== undefined) return frame;
  }
  return word(mem, cursor(mem, reference) + offset);
}
