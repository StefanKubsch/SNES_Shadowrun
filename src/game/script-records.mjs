// Payments share party balances; actor holder writes retain raw workspace access.
import { partyResourcesState } from '../state/party-resources.mjs';
import { scriptRecordState } from '../state/object-records.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { ACTOR_RECORD, ACTOR_TABLE } from '../data/actors.mjs';
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';

// 80:CD20: pay amount nuyen if there are enough. Returns whether they were paid.
export function payNuyen(wram, amount) {
  const state = partyResourcesState(workspaceMemory(wram)),
    low = state.fundsLow,
    high = state.fundsHigh;
  if (low < amount) {
    if (high === 0) return false;
    state.fundsHigh = high - 1;
  }
  state.fundsLow = low - amount;
  return true;
}

// 80:CBF7: the holder of actor (its entry's byte offset in the actor table) becomes
// holder; an actor without a state record keeps none.
export function setActorStateHolder(mem, actor, holder) {
  const at = (ACTOR_TABLE + ACTOR_RECORD + actor) & LONG_MASK,
    record = mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
  if (record === 0) return;
  // The original adds the record to 7E:0003 in 24 bits: past FFFC it reaches bank 7F.
  scriptRecordState(workspaceMemory(mem.wram), record).property = holder;
}
