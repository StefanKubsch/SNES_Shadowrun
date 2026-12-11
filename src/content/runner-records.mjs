// Live runner lookup queries. Keep the byte-read lifecycle path distinct from
// the word-read caller path until encoded content is replaced in phase 4.
import { decodeReference, encodeReference } from './reference-codec.mjs';
import {
  RUNNERS,
  RUNNER_OBJECT_NUMBERS,
  RUNNER_RECORD_POINTERS,
  RUNNER_RECORD_BANKS,
} from '../data/runners.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { runnerContent, memberRecordAddress } from './runners.mjs';
import { runnerState } from '../state/runners.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK, LONG_MASK } from '../constants/bits.mjs';

const ROW_BYTES = 2,
  MISSING_INDEX = WORD_MASK >>> 1;
const byteWord = (mem, at) => mem.read8(at) | (mem.read8(at + 1) << BYTE_BITS);
const decodedRow = (mem, index) =>
  mem.gameContent?.runnerRows && Number.isInteger(index) && index >= 0 && index < RUNNERS
    ? runnerContent(mem)[index]
    : undefined;
export const runnerObjectNumber = (mem, index) =>
  decodedRow(mem, index)?.object ??
  byteWord(mem, CODE_BANK_BASE + RUNNER_OBJECT_NUMBERS + index * ROW_BYTES);

export function findRunnerRecordIndex(mem, number, caller = false) {
  for (let index = RUNNERS - 1; index >= 0; index--) {
    const candidate =
      decodedRow(mem, index)?.object ??
      (caller
        ? dataBankWord(mem, RUNNER_OBJECT_NUMBERS, index * ROW_BYTES)
        : runnerObjectNumber(mem, index));
    if (candidate === number) return index;
  }
  return MISSING_INDEX;
}

// The pointer's offset wraps within its bank. A missing row deliberately reads
// the carried table alias, rather than silently substituting a regular runner.
export function runnerRecordCursor(mem, index, offset = 0, caller = false) {
  if (decodedRow(mem, index)) {
    const address = memberRecordAddress(mem, index);
    return (address & ~WORD_MASK) | ((address + offset) & WORD_MASK);
  }
  const row = index * ROW_BYTES,
    pointer = caller
      ? dataBankWord(mem, RUNNER_RECORD_POINTERS, row)
      : byteWord(mem, CODE_BANK_BASE + RUNNER_RECORD_POINTERS + row),
    at = CODE_BANK_BASE + RUNNER_RECORD_BANKS + row,
    bank = mem.read8(caller ? at & LONG_MASK : at);
  return (bank << WORD_BITS) | ((pointer + offset) & WORD_MASK);
}

// Original record positions, retained for the cursor interface. Values come from
// named stats, including Jake's mutable saved fields, rather than cartridge bytes.
const RECORD_FIELDS = [
  [null, 'body'],
  [null, 'magic'],
  [null, 'strength'],
  [null, 'unidentifiedAttribute'],
  [null, 'charisma'],
  [null, 'maxHealth'],
  ['skills', 'firearms'],
  ['skills', 'unarmedCombat'],
  ['skills', 'armedCombat'],
  ['skills', 'computer'],
  ['skills', 'leadership'],
  ['skills', 'negotiation'],
  ['spells', 'powerball'],
  ['spells', 'heal'],
  ['spells', 'invisibility'],
  ['spells', 'armour'],
  ['spells', 'summonSpirit'],
  ['spells', 'freeze'],
];
// The published runner record pointer (direct page A2 to A4, step 483): a runner's index from
// 1 in its record's bank, through the shared reference codec; any other record cursor (a
// missing row's table alias) keeps its address.
export const runnerRecordReference = (mem, cursor) =>
  encodeReference(mem.gameContent?.runnerReferences, cursor);
// The runner a published record pointer names, or -1 for another cursor.
export function runnerOfReference(mem, long) {
  const index = (long & WORD_MASK) - 1;
  return decodedRow(mem, index) &&
    runnerRecordReference(mem, memberRecordAddress(mem, index)) === long
    ? index
    : -1;
}
export const runnerRecordCursorOf = (mem, long) =>
  decodeReference(mem.gameContent?.runnerReferences, long);
export function runnerRecordAt(mem, cursor) {
  if (mem.gameContent?.runnerRows)
    for (let index = 0; index < RUNNERS; index++) {
      const start = memberRecordAddress(mem, index),
        offset = cursor - start;
      if (offset >= 0 && offset < RECORD_FIELDS.length) {
        const [group, field] = RECORD_FIELDS[offset],
          stats = runnerState(mem, index).stats;
        return group ? stats[group][field] : stats[field];
      }
    }
  return mem.read8(cursor);
}
