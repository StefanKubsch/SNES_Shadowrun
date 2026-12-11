// Named spell choices and selected spell resources. Only this migration bridge
// serializes the old menu columns, saved level reference and diagnostic arguments.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { spellSelectionState } from './spell-selection.mjs';
import { memberMenuState } from './member-menu.mjs';
import { indexedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { WINDOW_EDGE_FIELDS, windowEdges } from '../platform/window-edges.mjs';
import { memberRecordState } from './member-record.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// The eighth spell row's name lies past the seven spell name words, on the portrait
// window's edge bytes that follow them in the original (a platform buffer).
const SPELL_NAME_SEGMENTS = [
  [windowsText, WINDOW_TEXT_FIELDS, 'spellNames'],
  [windowEdges, WINDOW_EDGE_FIELDS, 'portrait'],
];
const states = new WeakMap();
export function memberSpellState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const menu = memberMenuState(mem),
    field = (name, index = 0) =>
      indexedField(mem.wram, WINDOW_TEXT_FIELDS, windowsText, name, index),
    selection = spellSelectionState(mem),
    choices = new Map(),
    record = memberRecordState(mem),
    skillsPointer = () => record.skillsPointer(menu.runnerIndex),
    address = (index) => record.spellAddress(menu.runnerIndex, index);
  state = Object.defineProperties(
    {},
    {
      script: {
        get: () => selection.script,
        set: (value) => {
          selection.script = value;
        },
      },
      name: {
        get: () => selection.name,
        set: (value) => {
          selection.name = value;
        },
      },
    },
  );
  state.level = (index) => record.spellLevel(menu.runnerIndex, index);
  state.addressCarry = (index) => (address(index) > WORD_MASK ? 1 : 0);
  state.choice = (row) => {
    let choice = choices.get(row);
    if (!choice) {
      const pointer = field('listIndices', row + 24);
      choice = Object.defineProperties(
        {},
        {
          text: field('listNames', row),
          name: continuedWord(mem.wram, SPELL_NAME_SEGMENTS, row * 2),
          script: field('listIndices', row),
          level: field('listIndices', row + 8),
          leaderScript: field('listIndices', row + 16),
          spell: {
            get: () => (pointer.get() - skillsPointer() - 6) & WORD_MASK,
            set(index) {
              pointer.set(address(index));
            },
          },
        },
      );
      choices.set(row, choice);
    }
    return choice;
  };
  state.select = (row) => selection.select(row);
  Object.defineProperty(state, 'selectedLevel', { get: () => selection.level });
  state.prepareCast = () => selection.prepareCast();
  states.set(mem, state);
  return state;
}
