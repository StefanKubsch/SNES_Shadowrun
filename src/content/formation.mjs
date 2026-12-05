// The distance each party member follows behind the leader, in trail steps.
import { tableEntries, rawTableWord } from '../data/named-tables.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const states = new WeakMap();
export function formationSpacing(mem, member) {
  let spacing = states.get(mem);
  if (!spacing) {
    spacing = tableEntries(mem, 'formation_slot_offsets').map((value) => value / 2);
    states.set(mem, spacing);
  }
  if (Number.isInteger(member) && member >= 0 && member < spacing.length) return spacing[member];
  // A missing member retains the original content alias.
  return rawTableWord(mem, 'formation_slot_offsets', (member * 2) & WORD_MASK) / 2;
}
