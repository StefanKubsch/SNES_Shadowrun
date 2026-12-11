// Request a Matrix scene, copy deck settings and resolve the decker's skill/health.
// Runner and party searches descend from the same runner index; misses retain
// the fields already published. Runner rows are content queries; encoded records stay
// in state.
import { partyState } from '../state/party.mjs';
import { matrixEntryState } from '../state/matrix-entry.mjs';
const DECK_MEMORY = 0x40;

// The party member from start down whose object number is the value, or -1.
function memberFrom(mem, start, value) {
  for (let member = start; member >= 0; member--)
    if (partyState(mem).member(member).number === value) return member;
  return -1;
}

export function enterMatrix(mem, a) {
  const state = matrixEntryState(mem, a);
  state.requestMatrix();
  state.room = state.returnRoom;
  state.memory = DECK_MEMORY;
  state.messages = state.messagesByte;
  state.system = state.systemByte;
  state.extraNodes = state.extraNodesByte;
  const runner = state.runnerIndex(state.deckerObject);
  if (runner < 0) return;
  state.selectRunner(runner);
  state.computerSkill = state.runnerComputer;
  const member = memberFrom(mem, runner, state.deckerObject);
  if (member < 0) return;
  const objectRecord = state.objectRecord(partyState(mem).member(member).slot);
  if (objectRecord === 0) return;
  state.health = state.record(objectRecord).count;
  state.deckerRecord = objectRecord;
}
