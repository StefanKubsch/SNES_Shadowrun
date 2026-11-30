// Request a Matrix scene, copy deck settings and resolve the decker's skill/health.
// Runner and party searches descend from the same runner index; misses retain
// the fields already published. Banked access and encoded records stay in state.
import { partyState } from '../state/party.mjs';
import { matrixEntryState } from '../state/matrix-entry.mjs';
import { RUNNER_LAST_INDEX } from '../data/runners.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const DECK_MEMORY = 0x40,
  ENTRY_BYTES = 2;

// The index from start down whose table word is the value, or -1 (the original's index
// below zero).
function searchDown(start, table, value) {
  for (let x = start; ;) {
    if (table(x) === value) return x;
    x = (x - ENTRY_BYTES) & WORD_MASK;
    if (x & WORD_SIGN) return -1;
  }
}

export function enterMatrix(mem, a) {
  const state = matrixEntryState(mem, a);
  state.requestMatrix();
  state.room = state.returnRoom;
  state.memory = DECK_MEMORY;
  state.messages = state.messagesByte;
  state.system = state.systemByte;
  state.extraNodes = state.extraNodesByte;
  const runner = searchDown(RUNNER_LAST_INDEX, state.runnerNumber, state.deckerObject);
  if (runner < 0) return;
  state.selectRunner(runner);
  state.computerSkill = state.runnerComputer;
  const member = searchDown(
    runner,
    (x) => partyState(mem).member(x / 2).number,
    state.deckerObject,
  );
  if (member < 0) return;
  const objectRecord = state.objectRecord(partyState(mem).member(member / 2).slot);
  if (objectRecord === 0) return;
  state.health = state.record(objectRecord).count;
  state.deckerRecord = objectRecord;
}
