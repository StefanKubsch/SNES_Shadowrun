// The member record cursor (the member record service pointer) for the scripts that
// read the record through it. Live spell menus read named runner stats.
import { memberRecordAddress, runnerMetadata } from '../content/runners.mjs';
import { runnerState } from './runners.mjs';
import { servicePointer } from './service-pointers.mjs';
import { SPELL_NAMES } from './jake.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const SKILLS_OFFSET = 6,
  SPELLS_OFFSET = 6;
const states = new WeakMap();
export function memberRecordState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {
    position: 0,
    prepare(index, position) {
      // The record cursor is the member record service pointer (F9 to FB).
      const address = memberRecordAddress(mem, index),
        pointer = servicePointer(mem.wram, 'memberRecord');
      pointer.offset = (address + position) & WORD_MASK;
      pointer.bank = address >>> WORD_BITS;
    },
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
