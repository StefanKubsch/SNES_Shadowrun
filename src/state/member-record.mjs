// Member record views for the spell menu: the record's skill and spell addresses, which
// the spell choices keep as level references, and spell levels from named runner stats.
import { memberRecordAddress, runnerMetadata } from '../content/runners.mjs';
import { runnerState } from './runners.mjs';
import { SPELL_NAMES } from './jake.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const SKILLS_OFFSET = 6,
  SPELLS_OFFSET = 6;
const states = new WeakMap();
export function memberRecordState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {
    skillsPointer(index) {
      return (memberRecordAddress(mem, index) + SKILLS_OFFSET) & WORD_MASK;
    },
    spellAddress(index, spell) {
      return state.skillsPointer(index) + SPELLS_OFFSET + spell;
    },
    spellLevel(index, spell) {
      const stats =
        Number.isInteger(index) && index >= 0 && index < 13
          ? runnerState(mem, index).stats
          : runnerMetadata(mem, index).stats;
      return stats.spells[SPELL_NAMES[spell]];
    },
  };
  states.set(mem, state);
  return state;
}
