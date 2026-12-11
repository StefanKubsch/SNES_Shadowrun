// Persistent spell selection and cast publication. The saved reference stays
// compatible with existing saves; menus and casting callers use named operations.
import { textId } from '../content/texts.mjs';
import { combatState } from './combat.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { WINDOW_EDGE_FIELDS, windowEdges } from '../platform/window-edges.mjs';
import { memberRecordAddress } from '../content/runners.mjs';
import { SPELL_NAMES, jakeState } from './jake.mjs';
import { objectWork, argumentWord } from './object-work.mjs';
import { lowPageWord } from './scratch-slots.mjs';
import { readStateByte } from './objects.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const SPELL_OFFSET = 12,
  LEADER_SCRIPT_COLUMN = 16,
  LEVEL_REFERENCE_COLUMN = 24;
// The eighth spell row's name lies past the seven spell name words, on the portrait
// window's edge bytes that follow them in the original (a platform buffer).
const SPELL_NAME_SEGMENTS = [
  [windowsText, WINDOW_TEXT_FIELDS, 'spellNames'],
  [windowEdges, WINDOW_EDGE_FIELDS, 'portrait'],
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
        // The saved spell name keeps the original text id.
        state.name = textId(mem, continuedWord(mem.wram, SPELL_NAME_SEGMENTS, row * 2).get());
        reference.set(menu('listIndices', row + LEVEL_REFERENCE_COLUMN).get());
      },
      // The cast takes the level reference as a long pointer at direct page A2 (the
      // object work blast centre word, then the bank word at A4) and the level as its
      // first argument.
      prepareCast() {
        const wram = mem.wram;
        ownedField(wram, objectWork, 'blastCentre').set(reference.get());
        lowPageWord(wram, 0xa4).set(WRAM_BANK);
        argumentWord(wram, 0).set(state.level);
      },
    },
    {
      script: combat('spellScript'),
      name: combat('spellName'),
      // The level the saved reference points to: one of the leader's spell levels, or
      // for any other reference the work RAM byte the original's long read in bank 7E
      // reaches, through the byte boundary (contract:original-index).
      level: {
        get() {
          const pointer = reference.get(),
            index = pointer - ((memberRecordAddress(mem, 0) + SPELL_OFFSET) & WORD_MASK);
          return index >= 0 && index < SPELL_NAMES.length
            ? jakeState(mem).spells[SPELL_NAMES[index]]
            : readStateByte(mem.wram, pointer);
        },
      },
    },
  );
  states.set(mem, state);
  return state;
}
