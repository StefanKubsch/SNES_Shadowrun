// Named action rows and selection workspace. The override shares flag row seven.
// A menu with all eleven actions has more rows than flag words: as in the original,
// flag rows 8 to 10 continue on the party slots that follow the flags.
import { STATE_LAYOUT } from './state-layout.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { windowManagerState } from './windows.mjs';
import { navigationState } from './menu.mjs';
import { fitListWindow, listTextIds } from '../data/menu-layout.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
export const ACTION_OVERRIDE_ROW = 7;
const ACTION_MASK_ARGUMENT = 0x65;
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
  const rows = new Map();
  state = Object.defineProperties(
    { windows: windowManagerState(mem.wram) },
    {
      accepted: scratchSlotField(mem.wram, ACTION_MASK_ARGUMENT),
      window: ownedField(mem.wram, windowsText, 'actionWindow'),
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
        ? listTextIds(mem, (WRAM_BANK << WORD_BITS) | STATE_LAYOUT.windowsText.actionNames, count)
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
