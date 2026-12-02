// Live packed stream sources (src/data/lz.mjs format): the bytes and words of a stream
// at its long source address, each byte's address wrapping within the 24-bit space.
// The stream encoding remains phase 4 data; the decoder owns its output.
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';

export const packedStreamByte = (mem, source, offset) => mem.read8((source + offset) & LONG_MASK);
export const packedStreamWord = (mem, source, offset) =>
  packedStreamByte(mem, source, offset) | (packedStreamByte(mem, source, offset + 1) << BYTE_BITS);
