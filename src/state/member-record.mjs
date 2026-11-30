// Member record cursor retained for the comparison projection and raw callers.
// Live spell menus read named runner stats; only this bridge knows the cursor layout.
import { memberRecordAddress, runnerMetadata } from '../content/runners.mjs';
import { hasDetachedObjects } from './objects.mjs';
import { runnerState } from './runners.mjs';
import { SPELL_NAMES } from './jake.mjs';
import { WORD_BITS, WORD_MASK, LONG_MASK } from '../constants/bits.mjs';

const RECORD_POINTER = 0xf9,
  RECORD_BANK = 0xfb,
  SKILLS_OFFSET = 6,
  SPELLS_OFFSET = 6;
const states = new WeakMap();
export function memberRecordState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {
    position: 0,
    prepare(index, position) {
      const address = memberRecordAddress(mem, index);
      mem.write16Bank0(RECORD_POINTER, (address + position) & WORD_MASK);
      mem.write8(RECORD_BANK, address >>> WORD_BITS);
    },
    skillsPointer(index) {
      return hasDetachedObjects(mem.wram)
        ? (memberRecordAddress(mem, index) + SKILLS_OFFSET) & WORD_MASK
        : mem.read16Bank0(RECORD_POINTER);
    },
    spellAddress(index, spell) {
      return state.skillsPointer(index) + SPELLS_OFFSET + spell;
    },
    spellLevel(index, spell) {
      if (hasDetachedObjects(mem.wram)) {
        const stats =
          Number.isInteger(index) && index >= 0 && index < 13
            ? runnerState(mem, index).stats
            : runnerMetadata(mem, index).stats;
        return stats.spells[SPELL_NAMES[spell]];
      }
      // Capture the bank before reading the live pointer, including bank carry.
      const bank = mem.read8(RECORD_BANK);
      return mem.read8(
        (((bank << WORD_BITS) | state.skillsPointer(index)) + SPELLS_OFFSET + spell) & LONG_MASK,
      );
    },
  };
  states.set(mem, state);
  return state;
}
