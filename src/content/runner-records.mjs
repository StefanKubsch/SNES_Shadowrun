// Live runner lookup queries. Keep the byte-read lifecycle path distinct from
// the word-read caller path until encoded content is replaced in phase 4.
import {
  RUNNERS,
  RUNNER_OBJECT_NUMBERS,
  RUNNER_RECORD_POINTERS,
  RUNNER_RECORD_BANKS,
} from '../data/runners.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK, LONG_MASK } from '../constants/bits.mjs';

const ROW_BYTES = 2,
  MISSING_INDEX = WORD_MASK >>> 1;
const byteWord = (mem, at) => mem.read8(at) | (mem.read8(at + 1) << BYTE_BITS);
export const runnerObjectNumber = (mem, index) =>
  byteWord(mem, CODE_BANK_BASE + RUNNER_OBJECT_NUMBERS + index * ROW_BYTES);

export function findRunnerRecordIndex(mem, number, caller = false) {
  for (let index = RUNNERS - 1; index >= 0; index--) {
    const candidate = caller
      ? dataBankWord(mem, RUNNER_OBJECT_NUMBERS, index * ROW_BYTES)
      : runnerObjectNumber(mem, index);
    if (candidate === number) return index;
  }
  return MISSING_INDEX;
}

// The pointer's offset wraps within its bank. A missing row deliberately reads
// the carried table alias, rather than silently substituting a regular runner.
export function runnerRecordCursor(mem, index, offset = 0, caller = false) {
  const row = index * ROW_BYTES,
    pointer = caller
      ? dataBankWord(mem, RUNNER_RECORD_POINTERS, row)
      : byteWord(mem, CODE_BANK_BASE + RUNNER_RECORD_POINTERS + row),
    at = CODE_BANK_BASE + RUNNER_RECORD_BANKS + row,
    bank = mem.read8(caller ? at & LONG_MASK : at);
  return (bank << WORD_BITS) | ((pointer + offset) & WORD_MASK);
}

// The byte of a runner record at a cursor from runnerRecordCursor (a long address).
export const runnerRecordAt = (mem, cursor) => mem.read8(cursor);
