// Restore runner health/magic and resolve Strength using named records/workspace.
import { runnerState } from '../state/runners.mjs';
import { partyState } from '../state/party.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { pointerWord } from '../system/open-bus.mjs';
import { RECORD_COUNT_MAX, RECORD_MAGIC, RUNNERS } from '../data/runners.mjs';
import {
  runnerObjectNumber,
  findRunnerRecordIndex,
  runnerRecordCursor,
} from '../content/runner-records.mjs';
import { ACTOR_RECORD, ACTOR_TABLE } from '../data/actors.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

// The magic points are ten times the magic attribute: twice it plus eight times it.
const MAGIC_DOUBLE_SHIFT = 1,
  MAGIC_EIGHT_SHIFT = 3;

// Actor record words retain their byte-wise content access.
const romWord = (mem, address) => mem.read8(address) | (mem.read8(address + 1) << BYTE_BITS);

// The member of object: the object or, when its number is not in the group, the leader
// (the original searches forever when neither is; stop is the reason); returns the
// object and its runner row (FFFE when the number is no runner's).
function findMember(mem, object, stop) {
  const { wram } = mem,
    inGroup = (number) => {
      const party = partyState(mem);
      for (let member = party.lastMember; member >= 0; member--)
        if (party.member(member).number === number) return true;
      return false;
    };
  let number = objectWord(mem, 'number', object);
  if (!inGroup(number)) {
    object = runnerLifecycleState(wram).player;
    number = objectWord(mem, 'number', object);
    if (!inGroup(number)) taskStop(stop);
  }
  return { object, index: findRunnerRecordIndex(mem, number) };
}

// Raise the state count of object's member by amount, at most the member's maximum
// (80:CECB). The member is found by the object number among the group, else by the
// leader's (the original searches forever when neither is in the group). Returns the
// member record pointer at the maximum and the maximum, the original's direct page
// values.
export function raiseStateCount(mem, object, amount) {
  const { wram } = mem,
    { object: member, index } = findMember(mem, object, 'task_cecb_endless_search'),
    record = runnerRecordCursor(mem, index, RECORD_COUNT_MAX),
    max = index < RUNNERS ? runnerState(mem, index).stats.maxHealth : mem.read8(record),
    objectRecord = objectWord(mem, 'record', member);
  if (objectRecord !== 0) {
    const recordState = runnerLifecycleState(wram).record(objectRecord),
      raised = recordState.count + amount;
    recordState.count = (raised & WORD_MASK) >= max ? max : raised & BYTE_MASK;
  }
  return { record, max };
}

// Raise the magic points of object's member by amount, at most ten times its magic
// attribute (80:CF2E); the member is found as for the state count. Returns the
// original's direct page values: the record pointer's bank, twice the magic attribute
// (which the original stores over the pointer's word) and the maximum.
export function raiseMagicPoints(mem, object, amount) {
  const { index } = findMember(mem, object, 'task_native_cf2e_player_outside_group'),
    record = runnerRecordCursor(mem, index, RECORD_MAGIC),
    doubleMagic =
      (index < RUNNERS ? runnerState(mem, index).stats.magic : mem.read8(record)) <<
      MAGIC_DOUBLE_SHIFT,
    // Eight times the attribute plus twice it.
    max = (doubleMagic << (MAGIC_EIGHT_SHIFT - MAGIC_DOUBLE_SHIFT)) + doubleMagic,
    runner = runnerState(mem, index),
    raised = (runner.magicPoints + amount) & WORD_MASK;
  runner.magicPoints = raised >= max ? max : raised;
  return { bank: record >>> WORD_BITS, doubleMagic, max };
}

// Refill the magic points and state counts of every runner with an object record
// (80:D079 with 80:D08A), from the last row to the first. Returns the original's direct
// page values of the first row: its record pointer and, when any runner was refilled,
// twice the last refilled magic attribute (a byte).
export function restoreRunners(mem) {
  const { wram } = mem;
  let record = 0,
    doubleMagic;
  for (let index = RUNNERS - 1; index >= 0; index--) {
    record = runnerRecordCursor(mem, index, RECORD_MAGIC);
    const number = runnerObjectNumber(mem, index),
      objectRecord = romWord(mem, ACTOR_TABLE + ACTOR_RECORD + number);
    if (objectRecord === 0) continue;
    const magic = runnerState(mem, index).stats.magic;
    doubleMagic = (magic << MAGIC_DOUBLE_SHIFT) & BYTE_MASK;
    runnerState(mem, index).magicPoints = ((magic << MAGIC_EIGHT_SHIFT) & BYTE_MASK) + doubleMagic;
    record = (record & ~WORD_MASK) | ((record + RECORD_COUNT_MAX - RECORD_MAGIC) & WORD_MASK);
    runnerLifecycleState(wram).record(objectRecord).count = runnerState(mem, index).stats.maxHealth;
  }
  return { record, doubleMagic };
}

// 80:D02F: the byte at offset of the runner record of the object in word 00 (its number
// searched in the runners' object numbers from the last down; a miss reads the entry
// before the table's first). The record's long pointer stays in the direct page words A2
// and A4 (only its bank byte written); the byte goes to word 00. A pointer into the
// system area reads the open bus (src/system/open-bus.mjs).
const STRENGTH_BYTE = 2;
function runnerRecordByte(mem) {
  const { wram } = mem,
    state = runnerLifecycleState(wram),
    number = objectWord(mem, 'number', state.objectArgument);
  const index = findRunnerRecordIndex(mem, number, true),
    record = runnerRecordCursor(mem, index, 0, true),
    pointer = record & WORD_MASK,
    bank = record >>> WORD_BITS;
  state.recordPointer = pointer;
  state.recordBank = bank;
  const value =
    index < RUNNERS
      ? runnerState(mem, index).stats.strength
      : pointerWord(mem, (bank << WORD_BITS) | pointer, state.recordOffset);
  state.objectArgument = value & BYTE_MASK;
}
// 80:D067: the Strength (record byte 2) of the runner object in word 00, returned in word
// 00. The return word of the lookup's JSR lies only in free stack bytes and is not
// reproduced (game state only, user decision 2026-11-17).
export function runnerStrength(mem) {
  runnerLifecycleState(mem.wram).recordOffset = STRENGTH_BYTE;
  runnerRecordByte(mem);
}
