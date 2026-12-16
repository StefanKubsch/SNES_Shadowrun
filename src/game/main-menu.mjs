// Main and save menus compose named window, selection and sound state.
import { NATIVE_TEXT } from '../data/native-texts.mjs';
import { textReference } from '../content/texts.mjs';
import { mainMenuState } from '../state/main-menu.mjs';
import { segmentSequence } from '../system/sequence-runner.mjs';
import { openWindow } from './window-open.mjs';
import { releaseWindowSequence } from './window-release.mjs';
import { chooseFromMenu } from './menu-choice.mjs';
import { playSoundEffectCall } from '../system/sound-effects.mjs';
import { karmaMenu } from './karma-menu.mjs';
import { printText } from './text-print.mjs';
import { waitForConfirmKey } from './confirm-key.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { FOUR_SAVE_SLOTS, ORIGINAL_SAVE_SLOTS, saveGame, saveSlotCount } from './save-slots.mjs';
import { PORT_BASE, PORT_TEXTS } from '../data/port-extension.mjs';
import { fitListWindow, listTextIds } from '../data/menu-layout.mjs';
import { CODE_BANK, CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const PLAIN_MENU = 0x80a6c7;
// The menus' window (0A, 0A, 0C columns; five rows, seven with four slots; three or
// five rows visible) and the menus' item lists.
const MENU_WINDOW = Object.freeze({
    left: 0x0a,
    top: 0x0a,
    columns: 0x0c,
    rows: 5,
    visibleRows: 3,
  }),
  EXTRA_SLOT_ROWS = FOUR_SAVE_SLOTS - ORIGINAL_SAVE_SLOTS,
  MAIN_MENU_ITEMS = 0xcec3,
  SAVE_MENU_ITEMS = 0xce65,
  MENU_COLUMN = 1,
  SAVE_ROW = 1;
// "Cannot save now" and its window.
const BLOCKED_WINDOW = Object.freeze({ columns: 0x0e, rows: 6 });
// The save sound: 80:C46E with the object FFFF, level and voice FF and sound 36.
const SAVE_SOUND = 0x36;

const negative = (value) => (value & WORD_SIGN) !== 0;
// A window's place, size and palette 0, fitted to the texts in
// another language.
function setWindow(h, left, top, columns, rows, ids, options) {
  const state = mainMenuState(h.a.mem);
  state.opening.left = left;
  state.opening.top = top;
  state.opening.columns = columns;
  state.opening.rows = rows;
  state.opening.palette = 0;
  fitListWindow(h.a.mem, ids, options);
}
// The menu's column, first row, visible rows and item list.
function setMenu(h, visibleRows, items, bank) {
  const state = mainMenuState(h.a.mem);
  state.value = MENU_COLUMN;
  state.row = 0;
  state.visibleRows = visibleRows;
  state.list = items;
  state.listBank = bank;
}
// The main menu's window released: its number from 1CED.
function* releaseMenuWindow(h, events) {
  const { mem } = h.a;
  yield () => {
    const state = mainMenuState(mem);
    state.argument = state.window;
  };
  yield* releaseWindowSequence(h, events);
}

// 80:CDD6: the save menu (see above), for lifted callers without the JSR frame; the
// confirm key and the menu choice keep their own.
export function* saveMenu(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = mainMenuState(mem);
  let stopped;
  yield () => {
    stopped = negative(state.timer);
    if (stopped) return;
    setWindow(
      h,
      MENU_WINDOW.left,
      MENU_WINDOW.top,
      BLOCKED_WINDOW.columns,
      BLOCKED_WINDOW.rows,
      [NATIVE_TEXT.saveBlocked],
      { column: 0 },
    );
  };
  if (!stopped) {
    yield* openWindow(h, events);
    yield () => (state.value = NATIVE_TEXT.saveBlocked);
    yield* printText(h, events, renderBuffer);
    yield* waitForConfirmKey(h, events);
    yield* releaseWindowSequence(h, events);
    return;
  }
  const four = saveSlotCount(h.a) === FOUR_SAVE_SLOTS;
  yield () =>
    setWindow(
      h,
      MENU_WINDOW.left,
      MENU_WINDOW.top,
      MENU_WINDOW.columns,
      MENU_WINDOW.rows + (four ? EXTRA_SLOT_ROWS : 0),
      [
        NATIVE_TEXT.exit,
        NATIVE_TEXT.saveGame1,
        NATIVE_TEXT.saveGame2,
        ...(four ? PORT_TEXTS.map(({ id }) => textReference(mem, id)) : []),
      ],
    );
  yield* openWindow(h, events);
  yield () => {
    state.window = state.argument;
    if (four)
      setMenu(
        h,
        MENU_WINDOW.visibleRows + EXTRA_SLOT_ROWS,
        PORT_BASE & WORD_MASK,
        PORT_BASE >>> WORD_BITS,
      );
    else setMenu(h, MENU_WINDOW.visibleRows, SAVE_MENU_ITEMS, CODE_BANK);
  };
  yield* chooseFromMenu(h, events, renderBuffer, PLAIN_MENU);
  let slot;
  yield () => {
    slot = state.argument;
    if (!slot || negative(slot)) return;
    // Slot n saves slot n - 1 (81:B17D).
    saveGame(mem, slot - 1, saveSlotCount(h.a) === FOUR_SAVE_SLOTS);
    state.argument = WORD_MASK;
    state.sound.level = BYTE_MASK;
    state.sound.voices = BYTE_MASK;
    state.value = SAVE_SOUND;
  };
  if (slot && !negative(slot)) yield* segmentSequence(() => playSoundEffectCall(h));
  yield* releaseMenuWindow(h, events);
}

// 80:CE6D: the main menu (see above). A sequence that ends with its RTS.
export function* mainMenuSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = mainMenuState(mem),
    ids = mem.language
      ? listTextIds(mem, CODE_BANK_BASE | MAIN_MENU_ITEMS, MENU_WINDOW.visibleRows).map((id) =>
          textReference(mem, id),
        )
      : [];
  for (;;) {
    yield () =>
      setWindow(h, MENU_WINDOW.left, MENU_WINDOW.top, MENU_WINDOW.columns, MENU_WINDOW.rows, ids);
    yield* openWindow(h, events);
    yield () => {
      state.window = state.argument;
      setMenu(h, MENU_WINDOW.visibleRows, MAIN_MENU_ITEMS, CODE_BANK);
    };
    yield* chooseFromMenu(h, events, renderBuffer, PLAIN_MENU);
    // The choice is kept over the window's release (PEI, PLA in the original).
    let chosen;
    yield () => {
      chosen = state.argument;
    };
    yield* releaseMenuWindow(h, events);
    if (!chosen || negative(chosen)) break;
    if (chosen === SAVE_ROW) yield* saveMenu(h, events, renderBuffer);
    else yield* karmaMenu(h, events, renderBuffer);
  }
}
