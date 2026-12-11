// Select loaded stream runs by their current source owner. Exceptional encoded
// queries retain per-byte long carry; the unpacker owns the output.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';

// Published stream words: the stream's index from 1 in its bank, or an unloaded pointer.
export const streamReference = (mem, source) =>
  encodeReference(mem.gameContent?.streamReferences, source) & WORD_MASK;
export const streamSource = (mem, reference) =>
  decodeReference(mem.gameContent?.streamReferences, reference);

export const packedStreamPlan = (mem, source) => mem.gameContent?.packedStreams?.get(source);

export const packedStreamByte = (mem, source, offset) => mem.read8((source + offset) & LONG_MASK);
export const packedStreamWord = (mem, source, offset) =>
  packedStreamByte(mem, source, offset) | (packedStreamByte(mem, source, offset + 1) << BYTE_BITS);
