// Live animation content: the direction tables and frame streams in bank 8C, read
// through the published stream and pointer cursors (long addresses) with each byte's
// long carry. The encoded streams remain phase 4 content.
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
import { animationByte } from './action-records.mjs';

// The bank the animation cursors are published with.
export const FRAME_BANK = 0x8c;

// The word at the cursor address + offset: a direction's frame offset (low byte) or
// a stream's picture word.
const byte = (mem, address) => animationByte(mem, address) ?? mem.read8(address);
export const frameWord = (mem, address, offset) =>
  byte(mem, (address + offset) & LONG_MASK) |
  (byte(mem, (address + offset + 1) & LONG_MASK) << BYTE_BITS);
