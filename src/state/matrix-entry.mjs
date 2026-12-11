// Matrix entry keeps caller reads and content reads distinct. View creation performs
// no I/O; caller words, byte copies and the record cursor remain live. The caller
// arguments are object work words; the selected runner's record cursor (A2 to A4) is
// the entry's own service words (step 271). The runner table and records are content
// queries (content/runner-records.mjs, phase 4; step 273).
import * as W from '../data/wram.mjs';
import { bankObjectWord } from './objects.mjs';
import { scriptRecordState } from './object-records.mjs';
import { objectWork } from './object-work.mjs';
import { matrixState } from './matrix.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { serviceWords, lowByte } from './service-words.mjs';
import { RUNNERS, RECORD_COMPUTER } from '../data/runners.mjs';
import {
  findRunnerRecordIndex,
  runnerOfReference,
  runnerRecordAt,
  runnerRecordCursor,
  runnerRecordCursorOf,
  runnerRecordReference,
} from '../content/runner-records.mjs';
import { runnerState } from './runners.mjs';
import { LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
const recordWords = serviceWords({ recordPointer: 0xa2, recordBankWord: 0xa4 });
const WORD_ARGUMENTS = { returnRoom: 'x', deckerObject: 'script' };
const BYTE_ARGUMENTS = { systemByte: 'kind', extraNodesByte: 'y', messagesByte: 'height' };
// The decker and scene fields the entry publishes. The original writes them through
// its data bank 80, whose low 8 KB mirror WRAM, so they are the named owner fields
// (step 272).
const MATRIX_ENTRY_FIELDS = {
  memory: 'deckerMemory',
  messages: 'messages',
  system: 'system',
  extraNodes: 'extraNodes',
  computerSkill: 'computerSkill',
  health: 'deckerHealth',
  deckerRecord: 'deckerRecord',
};
const SCENE_ENTRY_FIELDS = { request: 'request', room: 'room' };
const states = new WeakMap();
export function matrixEntryState(mem, a) {
  let accessors = states.get(mem);
  if (!accessors) states.set(mem, (accessors = new WeakMap()));
  let state = accessors.get(a);
  if (state) return state;
  const record = recordWords(mem.wram),
    recordBank = lowByte(record.recordBankWord);
  state = Object.defineProperties(
    {
      requestMatrix() {
        this.request = W.SCENE_REQUEST_MATRIX;
      },
      // The runner row of an object number, searched from the last row down, or -1.
      runnerIndex(number) {
        const index = findRunnerRecordIndex(mem, number, true);
        return index < RUNNERS ? index : -1;
      },
      selectRunner(index) {
        const cursor = runnerRecordReference(mem, runnerRecordCursor(mem, index, 0, true));
        record.recordPointer.set(cursor & WORD_MASK);
        recordBank.set(cursor >>> WORD_BITS);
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
        Object.entries(MATRIX_ENTRY_FIELDS).map(([name, field]) => [
          name,
          ownedField(mem.wram, matrixState, field),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(SCENE_ENTRY_FIELDS).map(([name, field]) => [
          name,
          ownedField(mem.wram, sceneRoomState, field),
        ]),
      ),
      runnerComputer: {
        get() {
          const at = (recordBank.get() << WORD_BITS) | record.recordPointer.get(),
            runner = runnerOfReference(mem, at);
          return runner >= 0
            ? runnerState(mem, runner).stats.skills.computer
            : runnerRecordAt(mem, (runnerRecordCursorOf(mem, at) + RECORD_COMPUTER) & LONG_MASK);
        },
      },
    },
  );
  accessors.set(a, state);
  return state;
}
