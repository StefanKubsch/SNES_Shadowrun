import { VmFault } from '../vm/memory.mjs';
import { unpackingState } from '../state/unpacking.mjs';
// Loaded streams execute literal and reference runs. Unusual starts and mutable
// memory streams retain the encoded parser below; both preserve ordered writes
// and publish the same compatibility results only after successful output.
import { tableEntries } from '../data/named-tables.mjs';
import { translatedStreamPlan } from '../data/language.mjs';
import {
  packedStreamByte,
  packedStreamWord,
  packedStreamPlan,
  streamReference,
} from '../content/packed-streams.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const LONG_MASK = 0xffffff,
  WRAM_STREAM_BANK = 0x7e,
  BANK_SHIFT = 16,
  BIT_STREAM_FIELD = 2,
  // The bit stream offset counts from the field after it.
  BIT_STREAM_BASE = 2,
  LITERALS = 4,
  WORD_BITS_COUNT = 16,
  // A reference copies its gamma value plus two bytes.
  REFERENCE_EXTRA = 2,
  // 80:9E7E unpacks 128 bytes.
  FIXED_LENGTH = 0x80;

// Unpack the stream at source (long address) into bank outputBank from offset start.
// Returns the offset after the last byte written.
export const unpack = (mem, source, outputBank, start) =>
  unpackWithState(mem, source, outputBank, start).cursor;

// The unpacker's run: limit is the output length (the stream's first word unless
// given). Returns the final state, the original's direct page fields, and the bits
// read (for the stream audits in tools/). A translation's runs replace the stream's;
// they exist only as runs, so another length finds no bytes to read.
export function unpackWithState(mem, source, outputBank, start, length = null, translated = null) {
  const plan = translated ?? packedStreamPlan(mem, source);
  if (!plan || (length === null ? !plan.hasHeader : length !== plan.state.limit)) {
    if (translated) throw new VmFault('rom_byte_absent', source);
    return unpackEncoded(mem, source, outputBank, start, length);
  }
  const bank = outputBank << BANK_SHIFT;
  let cursor = start;
  for (const run of plan.runs) {
    if (run instanceof Uint8Array)
      [cursor] = copyLiterals(mem, bank, cursor, (n) => run[n], 0, run.length);
    else [cursor] = copyReference(mem, bank, cursor, (start + run[0]) & WORD_MASK, run[1]);
  }
  const last = plan.runs.at(-1),
    reference = Array.isArray(last);
  return {
    ...plan.state,
    cursor,
    endIndex: reference ? cursor : plan.state.endIndex,
    endSource: reference ? (start + last[0] + last[1]) & WORD_MASK : cursor,
  };
}

// Literal words read both bytes before writing. A word at FFFF carries into
// the next bank, while reference copies wrap within their output bank.
function copyLiterals(mem, bank, cursor, read, literal, run) {
  const words = run >>> 1;
  for (let n = 0; n < words; n++) {
    const at = bank | cursor,
      low = read(literal),
      high = read(literal + 1);
    mem.write8(at, low);
    mem.write8((at + 1) & LONG_MASK, high);
    literal = (literal + 2) & WORD_MASK;
    cursor = (cursor + 2) & WORD_MASK;
  }
  if (words === 0 || run & 1) {
    mem.write8(bank | cursor, read(literal));
    literal = (literal + 1) & WORD_MASK;
    cursor = (cursor + 1) & WORD_MASK;
  }
  return [cursor, literal];
}
function copyReference(mem, bank, cursor, from, bytes) {
  for (let n = 0; n < bytes; n++) {
    mem.write8(bank | cursor, mem.read8(bank | from));
    from = (from + 1) & WORD_MASK;
    cursor = (cursor + 1) & WORD_MASK;
  }
  return [cursor, from];
}

// Exceptional encoded sources are parsed lazily: failures leave completed writes.
// The loader's observer records runs before the image can leave the content layer.
export function unpackEncoded(mem, source, outputBank, start, length = null, observe = null) {
  const read = (offset) => packedStreamByte(mem, source, offset),
    readWord = (offset) => packedStreamWord(mem, source, offset),
    lengths = tableEntries(mem, 'lz_bit_lengths');
  const limit = length ?? readWord(0);
  let bitStream = (readWord(BIT_STREAM_FIELD) + BIT_STREAM_BASE) & WORD_MASK,
    literal = LITERALS,
    cursor = start,
    count = 0,
    bitsLeft = 0,
    bits = 0,
    // The last run: the literal count, or for a reference its gamma value plus one.
    lastRun = 0,
    // The original's Y at the end: the literal offset after a literal run, the cursor
    // after a reference (its MVN steps Y along the output); its X: the cursor after a
    // literal run, the copy's source after a reference (the MVN steps X along it).
    endIndex = 0,
    endSource = 0,
    bitsRead = 0;
  // Bits come in stream order: each word is read with its first byte on top, the
  // highest bit first.
  const nextBit = () => {
    if (--bitsLeft < 0) {
      bitsLeft = WORD_BITS_COUNT - 1;
      const value = readWord(bitStream);
      bits = ((value & BYTE_MASK) << BYTE_BITS) | (value >>> BYTE_BITS);
      bitStream = (bitStream + 2) & WORD_MASK;
    }
    const bit = (bits & WORD_SIGN) !== 0;
    bits = (bits << 1) & WORD_MASK;
    bitsRead++;
    return bit;
  };
  // A gamma code: from 1, while a 0 bit follows append the next bit.
  const gamma = () => {
    let value = 1;
    while (!nextBit()) value = ((value << 1) | Number(nextBit())) & WORD_MASK;
    return value;
  };
  const advance = (bytes) => {
    count = (count + bytes) & WORD_MASK;
    return count >= limit;
  };
  // A reference: an absolute output position with as many bits as the count needs.
  const reference = () => {
    const high = count >>> BYTE_BITS;
    let width = high !== 0 ? lengths[high] + BYTE_BITS : lengths[count & BYTE_MASK];
    let position = 0;
    do {
      position = ((position << 1) | Number(nextBit())) & WORD_MASK;
      width = (width - 1) & WORD_MASK;
    } while (width !== 0);
    let from = (position + start) & WORD_MASK;
    const bytes = gamma() + REFERENCE_EXTRA;
    lastRun = (bytes - 1) & WORD_MASK;
    [cursor, from] = copyReference(mem, outputBank << BANK_SHIFT, cursor, from, bytes);
    observe?.(position, bytes);
    endIndex = cursor;
    endSource = from;
    return advance(bytes);
  };
  let afterReference = false;
  for (;;) {
    if (afterReference && nextBit()) {
      if (reference()) break;
      continue;
    }
    // Literals go out as words, then one byte for an odd run. A word written at
    // offset FFFF puts its second byte into the next bank, as absolute indexed
    // stores do. A run of 0 (the gamma value wraps) still copies one byte: the
    // original takes its single-byte path whenever the run has no whole word.
    const run = gamma();
    lastRun = run;
    [cursor, literal] = copyLiterals(mem, outputBank << BANK_SHIFT, cursor, read, literal, run);
    observe?.(null, run);
    endIndex = literal;
    endSource = cursor;
    if (advance(run)) break;
    if (reference()) break;
    afterReference = true;
  }
  return {
    limit,
    cursor,
    bitStream,
    literal,
    count,
    lastRun,
    bitsLeft,
    bits,
    endIndex,
    endSource,
    bitsRead,
  };
}

// Long callers select output bank, language redirection and fixed length. Results publish
// after success, with the stream reference whatever language or edit supplies the runs.
export const UNPACK_7E = Object.freeze({ outputBank: WRAM_STREAM_BANK, translated: true }),
  UNPACK_FIXED_7E = Object.freeze({ ...UNPACK_7E, length: FIXED_LENGTH }),
  UNPACK_7F = Object.freeze({ outputBank: WRAM_STREAM_BANK + 1, translated: false });
export function unpackLong(mem, pointer, bankWord, start, { outputBank, translated, length }) {
  const source = ((bankWord & BYTE_MASK) << BANK_SHIFT) | pointer,
    replaced = translated ? translatedStreamPlan(mem, source) : null,
    state = unpackWithState(mem, source, outputBank, start, length, replaced),
    published = streamReference(mem, source);
  unpackingState(mem.wram).publish(state, start, published, bankWord);
  return { length: state.limit, sourceEnd: state.endSource, outputEnd: state.endIndex };
}

// The stream form (80:9F4D, long form 80:F2A0): into bank 7E, reading the
// translation of the stream when the language has one (src/data/language.mjs).
export const unpackStream = (mem, source, start) =>
  unpackWithState(mem, source, WRAM_STREAM_BANK, start, null, translatedStreamPlan(mem, source))
    .cursor;

// The output length word of the stream at source (its translation when the language
// has one), read before unpacking.
export function streamOutputLength(mem, source) {
  const plan = translatedStreamPlan(mem, source) ?? packedStreamPlan(mem, source);
  return plan?.hasHeader ? plan.state.limit : packedStreamWord(mem, source, 0);
}
