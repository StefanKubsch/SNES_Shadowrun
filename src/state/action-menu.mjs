// Named action rows and selection workspace. The override shares flag row seven.
// A menu with all eleven actions has more rows than flag words: as in the original,
// flag rows 8 to 10 continue on the party slots that follow the flags.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
import { navigationState } from './menu.mjs';
import { fitListWindow, listTextIds } from '../data/menu-layout.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
export const ACTION_OVERRIDE_ROW = 7;
const ACTION_MASK_ARGUMENT = 0x65,
  ACTION_WINDOW_ARGUMENT = 0x68;
const FLAG_SEGMENTS = [
    [windowsText, WINDOW_TEXT_FIELDS, 'actionFlags'],
    [combatState, COMBAT_FIELDS, 'groupSlots'],
  ],
  HOTKEY_SEGMENTS = [
    [windowsText, WINDOW_TEXT_FIELDS, 'actionHotkeys'],
    [windowsText, WINDOW_TEXT_FIELDS, 'actionFlags'],
  ];
const states = new WeakMap();
export function actionMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    rows = new Map();
  state = Object.defineProperties(
    { windows: windowManagerState(mem) },
    {
      accepted: workspaceWord(raw, ACTION_MASK_ARGUMENT),
      window: workspaceWord(raw, ACTION_WINDOW_ARGUMENT),
      override: ownedField(mem.wram, windowsText, 'actionFlags', ACTION_OVERRIDE_ROW),
    },
  );
  state.row = (index) => {
    let row = rows.get(index);
    if (!row) {
      row = Object.defineProperties(
        {},
        {
          text: indexedField(mem.wram, WINDOW_TEXT_FIELDS, windowsText, 'actionNames', index),
          flag: continuedWord(mem.wram, FLAG_SEGMENTS, index * 2),
          hotkey: continuedWord(mem.wram, HOTKEY_SEGMENTS, index * 2),
        },
      );
      rows.set(index, row);
    }
    return row;
  };
  state.fitWindow = (count) =>
    fitListWindow(
      mem,
      mem.language
        ? listTextIds(mem, (WRAM_BANK << WORD_BITS) | WINDOW_TEXT_FIELDS.actionNames.base, count)
        : [],
    );
  state.configureChoice = (a, column, visibleRows) =>
    navigationState(a).configure({
      window: state.windows.windowArgument,
      column,
      row: 0,
      visibleRows,
      values: [],
      storage: 'action',
    });
  states.set(mem, state);
  return state;
}
