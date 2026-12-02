// Persistent spell selection and cast publication. The saved reference stays
// compatible with existing saves; menus and casting callers use named operations.
import { combatState } from './combat.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { memberRecordAddress } from '../content/runners.mjs';
import { SPELL_NAMES, jakeState } from './jake.mjs';
import { WRAM_BASE, WRAM_BANK } from '../constants/memory-map.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const CAST_REFERENCE = 0xa2,
  CAST_BANK = 0xa4,
  CAST_ARGUMENT = 0,
  SPELL_OFFSET = 12,
  LEADER_SCRIPT_COLUMN = 16,
  LEVEL_REFERENCE_COLUMN = 24;
// The eighth spell row's name lies past the seven spell name words, on the portrait
// HDMA bytes that follow them in the original.
const SPELL_NAME_SEGMENTS = [
  [windowsText, WINDOW_TEXT_FIELDS, 'spellNames'],
  [windowsText, WINDOW_TEXT_FIELDS, 'portraitHdma'],
];
const states = new WeakMap();
export function spellSelectionState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const combat = (name) => ownedField(mem.wram, combatState, name),
    menu = (name, index) => indexedField(mem.wram, WINDOW_TEXT_FIELDS, windowsText, name, index),
    reference = combat('spellLevelPointer');
  state = Object.defineProperties(
    {
      select(row) {
        state.script = menu('listIndices', row + LEADER_SCRIPT_COLUMN).get();
        state.name = continuedWord(mem.wram, SPELL_NAME_SEGMENTS, row * 2).get();
        reference.set(menu('listIndices', row + LEVEL_REFERENCE_COLUMN).get());
      },
      prepareCast() {
        mem.write16Bank0(CAST_REFERENCE, reference.get());
        mem.write16Bank0(CAST_BANK, WRAM_BANK);
        mem.write16Bank0(CAST_ARGUMENT, state.level);
      },
    },
    {
      script: combat('spellScript'),
      name: combat('spellName'),
      level: {
        get() {
          const pointer = reference.get(),
            index = pointer - ((memberRecordAddress(mem, 0) + SPELL_OFFSET) & WORD_MASK);
          return index >= 0 && index < SPELL_NAMES.length
            ? jakeState(mem).spells[SPELL_NAMES[index]]
            : mem.read8(WRAM_BASE + pointer);
        },
      },
    },
  );
  states.set(mem, state);
  return state;
}
