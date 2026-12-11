// Party rewards retain word carry, saturation and learned-spell insertion order.
import { runnerState } from '../state/runners.mjs';
import { partyResourcesState } from '../state/party-resources.mjs';
import { learnedSpellState } from '../state/learned-spells.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const WORD = WORD_MASK + 1;

// 80:CDB2: karma plus amount.
export const addKarma = (mem, amount) =>
  (partyResourcesState(mem).karma = (partyResourcesState(mem).karma + amount) & WORD_MASK);

// 80:CCDB: nuyen plus amount, at most FFFFFFFF.
export function addNuyen(mem, amount) {
  const state = partyResourcesState(mem),
    sum = state.fundsLow + amount;
  if (sum < WORD) {
    state.fundsLow = sum;
    return;
  }
  const high = (state.fundsHigh + 1) & WORD_MASK;
  state.fundsLow = sum & WORD_MASK;
  state.fundsHigh = high || WORD_MASK;
  if (!high) state.fundsLow = WORD_MASK;
}

// 80:8B8A: the shown member's magic points plus the low byte of amount.
export function addMemberMagicPoints(mem, amount) {
  const runner = runnerState(mem, partyResourcesState(mem).selectedMember);
  runner.magicPoints += amount;
}

const SPELL_BYTES = 2,
  SPELL_ENTRIES = WORD / SPELL_BYTES;
// 80:E1B3: add the spell to the learned spells unless they hold it.
export function learnSpell(mem, spell) {
  const state = learnedSpellState(mem.wram);
  for (let entry = 0, n = 0; n < SPELL_ENTRIES; entry = (entry + SPELL_BYTES) & WORD_MASK, n++) {
    const known = state.readSpell(entry);
    if (known === 0) {
      state.writeSpell(entry + SPELL_BYTES, 0);
      state.writeSpell(entry, spell);
      return;
    }
    if (known === spell) return;
  }
  taskStop('task_native_spell_list_unbounded');
}
