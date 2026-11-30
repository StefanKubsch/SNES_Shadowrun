// Matrix entry keeps caller reads and banked state accesses distinct. View creation
// performs no I/O; caller words, byte copies and the record cursor remain live.
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { bankObjectWord } from './objects.mjs';
import { scriptRecordState } from './object-records.mjs';
import {
  RUNNER_OBJECT_NUMBERS,
  RUNNER_RECORD_BANKS,
  RUNNER_RECORD_POINTERS,
  RECORD_COMPUTER,
} from '../data/runners.mjs';
import { BYTE_MASK, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
const RECORD_POINTER = 0xa2,
  RECORD_BANK = 0xa4;
const WORD_ARGUMENTS = {
  returnRoom: 2,
  deckerObject: 8,
};
const BYTE_ARGUMENTS = { systemByte: 0, extraNodesByte: 4, messagesByte: 6 };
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
  const address = (offset) => ((dataBankOf(a) << WORD_BITS) + offset) & LONG_MASK,
    bankWord = (offset) => a.mem.read16(address(offset));
  state = Object.defineProperties(
    {
      requestMatrix() {
        this.request = W.SCENE_REQUEST_MATRIX;
      },
      runnerNumber: (offset) => bankWord(RUNNER_OBJECT_NUMBERS + offset),
      selectRunner(offset) {
        mem.write16Bank0(RECORD_POINTER, bankWord(RUNNER_RECORD_POINTERS + offset));
        mem.write8(RECORD_BANK, mem.read8(address(RUNNER_RECORD_BANKS + offset)));
      },
      objectRecord: (slot) => bankObjectWord(a, 'record', slot),
      record: (id) => scriptRecordState(mem, id),
    },
    {
      ...Object.fromEntries(
        Object.entries(WORD_ARGUMENTS).map(([name, at]) => [
          name,
          { get: () => mem.read16Bank0(at) },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTE_ARGUMENTS).map(([name, at]) => [name, { get: () => mem.read8(at) }]),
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
          const record = (mem.read8(RECORD_BANK) << WORD_BITS) | mem.read16Bank0(RECORD_POINTER);
          return mem.read8((record + RECORD_COMPUTER) & LONG_MASK);
        },
      },
    },
  );
  accessors.set(a, state);
  return state;
}
