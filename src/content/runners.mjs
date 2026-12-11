// Runner defaults from validated asset records. Raw-ROM tools and exceptional
// indices retain their existing content boundary.
import {
  RUNNERS,
  RUNNER_EQUIPMENT_ROWS,
  RUNNER_OBJECT_NUMBERS,
  RUNNER_RECORD_POINTERS,
  RUNNER_RECORD_BANKS,
  RUNNER_PORTRAITS,
  RUNNER_DATAJACKS,
  RUNNER_NAMES,
  RECORD_ATTRIBUTE,
  RECORD_SKILL,
  RECORD_SPELL,
  namedRunnerStats,
} from '../data/runners.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { textReference } from './texts.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_MASK, WORD_BITS } from '../constants/bits.mjs';

export const runnerContent = (mem) => mem.gameContent.runnerRows;
// The row offset where the original search without a match ends (0 minus 2).
const NO_MATCH_ROW = WORD_MASK - 1;

// Unequipping searches one row beyond the regular runners. It overlaps the first
// immutable attributes in the original content; keep that row rather than dropping it.
export function defaultEquipment(mem, index) {
  if (index < RUNNERS) return runnerContent(mem)[index];
  const at = CODE_BANK_BASE + RUNNER_EQUIPMENT_ROWS + index * 8,
    byte = (n) => mem.read8(at + n),
    word = (n) => byte(n) | (byte(n + 1) << BYTE_BITS);
  return {
    armour: { object: word(0), rating: byte(2) },
    weapon: { object: word(3), kind: byte(5), damage: byte(6), range: byte(7) },
  };
}

// Last matching runner, as the original tables are searched from the end.
export function findRunnerIndex(mem, number) {
  const rows = runnerContent(mem);
  for (let index = rows.length - 1; index >= 0; index--)
    if (rows[index].object === number) return index;
  return -1;
}
// The glove name (a text reference) of a runner object, from the last matching row. Without a match the
// original search ends at row FFFE and reads the name before the column, carrying into
// the next bank as its long-indexed read (a contract range of the original bytes).
export function runnerNameForObject(mem, number) {
  const index = findRunnerIndex(mem, number);
  if (index >= 0) return textReference(mem, runnerContent(mem)[index].name);
  const at = CODE_BANK_BASE + RUNNER_NAMES + NO_MATCH_ROW;
  return textReference(
    mem,
    mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS),
  );
}
export const memberRecordAddress = (mem, index) => runnerMetadata(mem, index).record;
// The missing-row alias remains a content boundary for diagnostic fixtures.
export function runnerMetadata(mem, index) {
  if (Number.isInteger(index) && index >= 0 && index < RUNNERS) return runnerContent(mem)[index];
  const row = (index * 2) & WORD_MASK,
    pointer = dataBankWord(mem, RUNNER_RECORD_POINTERS, row),
    bank = dataBankWord(mem, RUNNER_RECORD_BANKS, row) & BYTE_MASK,
    address = (bank << WORD_BITS) | pointer,
    byte = (offset) => mem.read8((bank << WORD_BITS) | ((pointer + offset) & WORD_MASK)),
    fields = (offsets) =>
      Object.fromEntries(Object.entries(offsets).map(([name, at]) => [name, byte(at)]));
  return {
    object: dataBankWord(mem, RUNNER_OBJECT_NUMBERS, row),
    record: address,
    portrait: dataBankWord(mem, RUNNER_PORTRAITS, row),
    datajack: dataBankWord(mem, RUNNER_DATAJACKS, row) !== 0,
    name: dataBankWord(mem, RUNNER_NAMES, row),
    stats: namedRunnerStats({
      ...fields(RECORD_ATTRIBUTE),
      skills: fields(RECORD_SKILL),
      spells: fields(RECORD_SPELL),
    }),
  };
}
