// Ask Yes or No at the caller's position, then release the question window.
// The captured answer survives release; No and cancellation both return zero.
import { NATIVE_TEXT } from '../data/native-texts.mjs';
import { confirmationState } from '../state/confirmation.mjs';
import { openWindow } from './window-open.mjs';
import { releaseWindowSequence } from './window-release.mjs';
import { chooseFromMenu, MENU } from './menu-choice.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { fitListWindow } from '../data/menu-layout.mjs';
import { WORD_MASK, WORD_BITS } from '../constants/bits.mjs';

const WINDOW_COLUMNS = 6,
  WINDOW_ROWS = 4,
  VISIBLE_ROWS = 2,
  MENU_COLUMN = 1,
  YES_NO_ITEMS = 0x80cd91,
  YES_NO_TEXTS = [NATIVE_TEXT.yes, NATIVE_TEXT.no, 0],
  YES = WORD_MASK,
  NO = 0,
  // The menu's answer for No (row 1) and a cancel.
  NO_ROW = 1,
  CANCEL = WORD_MASK;
export function* askYesNoSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = confirmationState(mem);
  yield () => {
    state.opening.columns = WINDOW_COLUMNS;
    state.opening.rows = WINDOW_ROWS;
    state.opening.palette = 0;
    fitListWindow(mem, YES_NO_TEXTS);
  };
  yield* openWindow(h, events);
  yield () => {
    state.window = state.result;
    state.column = MENU_COLUMN;
    state.row = 0;
    state.visibleRows = VISIBLE_ROWS;
    state.list = YES_NO_ITEMS & WORD_MASK;
    state.listBank = YES_NO_ITEMS >>> WORD_BITS;
  };
  yield* chooseFromMenu(h, events, renderBuffer, MENU);
  let answer;
  yield () => {
    const choice = state.result;
    // Capture before release can overwrite the shared result and window arguments.
    answer = choice === CANCEL || choice === NO_ROW ? NO : YES;
    state.result = state.window;
  };
  yield* releaseWindowSequence(h, events);
  yield () => {
    state.result = answer;
  };
}
