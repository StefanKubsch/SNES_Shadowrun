// Matrix entry keeps caller reads and banked state accesses distinct. View creation
// performs no I/O; caller words, byte copies and the record cursor remain live. The
// caller arguments are object work words; the selected runner's record cursor (A2 to
// A4) is the entry's own service words (step 271).
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { bankObjectWord } from './objects.mjs';
import { scriptRecordState } from './object-records.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { serviceWords, lowByte } from './service-words.mjs';
import {
  RUNNER_OBJECT_NUMBERS,
  RUNNER_RECORD_BANKS,
  RUNNER_RECORD_POINTERS,
  RECORD_COMPUTER,
} from '../data/runners.mjs';
import { BYTE_MASK, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
const recordWords = serviceWords({ recordPointer: 0xa2, recordBankWord: 0xa4 });
const WORD_ARGUMENTS = { returnRoom: 'x', deckerObject: 'script' };
const BYTE_ARGUMENTS = { systemByte: 'kind', extraNodesByte: 'y', messagesByte: 'height' };
const BANK_BYTES = {
  memory: W.DECKER_MEMORY,
  messages: W.MATRIX_MESSAGES,
  system: W.MATRIX_SYSTEM,
  extraNodes: W.MATRIX_EXTRA_NODES,
  computerSkill: W.DECKER_COMPUTER_SKILL,
  health: W.DECKER_HEALTH,
};
const BANK_WORDS = { request: W.SCENE_REQUEST, deckerRecord: W.DECKER_RECORD };
const states = new WeakMap();
export function matrixEntryState(mem, a) {
  let accessors = states.get(mem);
  if (!accessors) states.set(mem, (accessors = new WeakMap()));
  let state = accessors.get(a);
  if (state) return state;
  const record = recordWords(mem.wram),
    recordBank = lowByte(record.recordBankWord);
  const address = (offset) => ((dataBankOf(a) << WORD_BITS) + offset) & LONG_MASK,
    bankWord = (offset) => a.mem.read16(address(offset));
  state = Object.defineProperties(
    {
      requestMatrix() {
        this.request = W.SCENE_REQUEST_MATRIX;
      },
      runnerNumber: (offset) => bankWord(RUNNER_OBJECT_NUMBERS + offset),
      selectRunner(offset) {
        record.recordPointer.set(bankWord(RUNNER_RECORD_POINTERS + offset));
        recordBank.set(mem.read8(address(RUNNER_RECORD_BANKS + offset)));
      },
      objectRecord: (slot) => bankObjectWord(a, 'record', slot),
      record: (id) => scriptRecordState(mem, id),
    },
    {
      ...Object.fromEntries(
        Object.entries(WORD_ARGUMENTS).map(([name, field]) => [
          name,
          ownedField(mem.wram, objectWork, field),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTE_ARGUMENTS).map(([name, field]) => [
          name,
          ownedByte(mem.wram, objectWork, field, 0, 0),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(BANK_BYTES).map(([name, at]) => [
          name,
          {
            set(value) {
              a.mem.write8(address(at), value & BYTE_MASK);
            },
          },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(BANK_WORDS).map(([name, at]) => [
          name,
          {
            set(value) {
              a.mem.write16(address(at), value);
            },
          },
        ]),
      ),
      room: {
        set(value) {
          mem.write16((W.WRAM + W.ROOM) & LONG_MASK, value);
        },
      },
      runnerComputer: {
        get() {
          const at = (recordBank.get() << WORD_BITS) | record.recordPointer.get();
          return mem.read8((at + RECORD_COMPUTER) & LONG_MASK);
        },
      },
    },
  );
  accessors.set(a, state);
  return state;
}
