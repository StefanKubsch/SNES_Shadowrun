// Choose a learned spell while keeping the saved-window and live list aliases.
// With no spells the caller's existing saved window is still released.
import { learnedSpellState } from '../state/learned-spells.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { spellNameText, spellWidthText } from '../content/texts.mjs';
import { openWindow } from './window-open.mjs';
import { releaseWindowSequence } from './window-release.mjs';
import { chooseFromMenu, MENU } from './menu-choice.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { LIST_ENTRY_LIMIT, SPELL_WINDOW } from '../data/native-spell-choice.mjs';
import { TEXT_EXIT } from '../data/port-extension.mjs';
import { fitListWindow } from '../data/menu-layout.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// The menu's first column and its cancel word, and the result without a spell.
const MENU_COLUMN = 1,
  CANCELLED = WORD_MASK,
  NO_SPELL = 0;

// The menu list: each learned spell's name text (in the order of the list) after Exit.
// The original has no bound; the port stops after 32,768 entries.
function listSpellNames(mem) {
  const state = learnedSpellState(mem);
  let x = 0;
  for (let n = 0; ; n++) {
    if (n === LIST_ENTRY_LIMIT) taskStop('task_native_e1cf_list_unbounded');
    const spell = state.readSpell(x);
    if (spell === 0) break;
    const name = spellNameText(mem, spell);
    state.writeName(x, name);
    x = (x + 2) & WORD_MASK;
  }
  state.writeName(x, 0);
  state.header = TEXT_EXIT;
}

// The spell of the chosen menu row (the row's list word before it), or null for Exit
// or a cancel.
function chosenSpell(wram, row) {
  if (row === CANCELLED) return null;
  const doubled = (row << 1) & WORD_MASK;
  // Exit (row 0) doubles to zero, as does row 32768.
  if (doubled === 0) return null;
  return learnedSpellState(workspaceMemory(wram)).readSpell((doubled - 2) & WORD_MASK);
}

// 80:E1CF: choose one of the learned spells; DP 00 gets it or 0. A sequence that ends
// with the native's RTS.
export function* chooseSpellSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    { wram } = mem,
    state = learnedSpellState(mem);
  let spells,
    spell = null;
  yield () => {
    spells = state.readSpell(0) !== 0;
    if (!spells) return;
    Object.assign(state.windows.opening, {
      left: SPELL_WINDOW.left,
      top: SPELL_WINDOW.top,
      columns: SPELL_WINDOW.columns,
      rows: SPELL_WINDOW.rows,
      attributes: 0,
    });
    // Another language fits the window to the names before it opens.
    if (mem.language) {
      const ids = [];
      for (let row = 0; row < LIST_ENTRY_LIMIT; row++) {
        const number = state.readSpell(2 * row);
        if (!number) break;
        ids.push(spellWidthText(mem, number));
      }
      fitListWindow(mem, [TEXT_EXIT, ...ids]);
    }
  };
  if (spells) {
    yield* openWindow(h, events);
    yield () => {
      state.window = state.windows.windowArgument;
      listSpellNames(mem);
      state.configureChoice(h.a, MENU_COLUMN, SPELL_WINDOW.visibleRows);
    };
    yield* chooseFromMenu(h, events, renderBuffer, MENU);
    yield () => {
      spell = chosenSpell(wram, state.windows.windowArgument);
    };
  }
  // The result is kept over the window's release (on the stack in the original).
  yield () => (state.windows.windowArgument = state.window);
  yield* releaseWindowSequence(h, events);
  yield () => {
    state.windows.windowArgument = spell ?? NO_SPELL;
  };
}
