import { memberMenuContent } from '../content/member-menus.mjs';
import { findRunnerIndex } from '../content/runners.mjs';
import { memberMenuState } from '../state/member-menu.mjs';
import { jakeState } from '../state/jake.mjs';
import { partyState } from '../state/party.mjs';
import { statusDisplayState } from '../state/status-display.mjs';
// A selected party member: attributes, health, magic, equipment and portrait,
// followed by the item, spell, skill and notes submenus. Sound is dimmed until closing.
import { segmentSequence } from '../system/sequence-runner.mjs';
import { openWindow } from './window-open.mjs';
import {
  releaseWindowSequence,
  releaseNoticeWindowsSequence,
  putGloveAwaySequence,
} from './window-release.mjs';
import { setTextCursor, printNumber } from './window-text.mjs';
import { printText } from './text-print.mjs';
import { decimalNumber } from './decimal-number.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { equipmentRows } from './equipment-window.mjs';
import { memberPortrait } from './member-portrait.mjs';
import { closeDialog, clearFixedColourInPlace } from './dialog-screen.mjs';
import { sendApuCommandInPlace } from '../apu/audio-routines.mjs';
import { chooseFromMenu, MENU } from './menu-choice.mjs';
import { itemMenu, ITEM_ENTRIES } from './item-menu.mjs';
import { spellMenu, STATUS_ENTRY } from './member-spell-menu.mjs';
import { skills, notes } from './status-submenus.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { STATUS_LAYOUT } from '../data/native-member-spell-menu.mjs';
import {
  MENU_WINDOW,
  STATUS_MENU_ITEMS,
  STATUS_ROWS,
  STATUS_VOLUME_TARGET,
  STATUS_WINDOW_SHAPE,
  TEXT_MONEY,
  TEXT_SLASH,
  translatedMenuWindow,
} from '../system/native-status-screen.mjs';
import { JAKE_ALTERNATE_PORTRAIT_DIALOG, JAKE_OBJECT_NUMBER } from '../data/runners.mjs';
import { APU_COMMAND_VOLUME_TARGET } from '../constants/sound-commands.mjs';
import { CODE_BANK, CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

// The entries: the script native, Start and Y in the player control.
export const NATIVE_ENTRY = 0x80ea6e,
  START_ENTRY = 0x80ea89,
  ITEMS_ENTRY = 0x80ea8e;
const SKILLS_MENU = 0x80e834,
  NOTES_MENU = 0x80e8c8;
// The submenus the jump table 80:ED2E (JMP (ED2E,X) at 80:ECEA) may name.
export const STATUS_SUBMENUS = Object.freeze([
  ...Object.keys(ITEM_ENTRIES).map(Number),
  STATUS_ENTRY,
  SKILLS_MENU,
  NOTES_MENU,
]);
// The attribute labels follow the rows; the attributes from index 6 down, the record's
// byte after the third attribute is skipped; the submenus' jump table; the restored
// sound level; the mark set; the first submenu (items) for 1F64.
const SUBMENUS = 0xed2e,
  FULL_VOLUME = 0x7f7f,
  MARK_SET = WORD_MASK,
  FIRST_SUBMENU = 1,
  MENU_COLUMN = 1,
  MAGIC_SCALE_SHIFT = 2,
  KARMA_SHIFT = 3;
const TEXT_KARMA = 0x7117,
  TEXT_SPELL = 0x7484,
  TEXT_WEAPON = 0x7125,
  TEXT_ARMOUR = 0x70b6;

const negative = (value) => (value & WORD_SIGN) !== 0;

// Status screen entry, rendering and submenu lifecycle.
export function* statusScreen(h, events, entry = NATIVE_ENTRY, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    display = statusDisplayState(mem),
    native = entry === NATIVE_ENTRY;
  // Cursor, text and number arguments share the window workspace.
  const cursor = function* (column, row) {
    yield () => {
      display.value = column;
      if (row !== undefined) display.text.cursorRowArgument = row;
    };
    yield* segmentSequence(() => setTextCursor(h));
  };
  const text = function* (id) {
    yield () => (display.value = id);
    yield* printText(h, events, renderBuffer);
  };
  const number = function* (value) {
    yield () => (display.value = value());
    yield* printNumber(h, events, renderBuffer);
  };
  // The object's state count from its record.
  const keepStateCount = (object) => {
    memberMenuState(mem).health = display.readHealth(object);
  };
  // Whether the object's number is in the group (searched from the group's index down).
  const inGroup = (object) => {
    const objectNumber = objectWord(mem, 'number', object);
    for (let at = partyState(mem).lastIndex; !negative(at); at = (at - 2) & WORD_MASK)
      if (partyState(mem).member(at / 2).number === objectNumber) return true;
    return false;
  };

  yield () => {
    memberMenuState(mem).itemsAtOnce = entry === ITEMS_ENTRY ? MARK_SET : 0;
  };
  yield () => sendApuCommandInPlace(h, APU_COMMAND_VOLUME_TARGET, STATUS_VOLUME_TARGET);
  // Capture the native's object before notice cleanup changes shared arguments.
  let object;
  yield () => {
    memberMenuState(mem).active = MARK_SET;
    if (native) object = display.argument;
  };
  yield* releaseNoticeWindowsSequence(h, events);
  yield () => {
    if (!native) {
      const tag = display.targetTag;
      object = negative(tag) ? display.player : display.targetObject;
    }
    keepStateCount(object);
    if (!inGroup(object)) {
      object = display.player;
      keepStateCount(object);
      if (!inGroup(object)) taskStop('task_ea6e_endless_search');
    }
    // The runner of the object's number (from the last; none leaves FFFE).
    const number = objectWord(mem, 'number', object);
    memberMenuState(mem).runnerIndex = findRunnerIndex(mem, number);
    memberMenuState(mem).number = number;
    memberMenuState(mem).object = object;
  };
  yield* putGloveAwaySequence(h, events);
  yield () => clearFixedColourInPlace(h);
  yield () => {
    const state = memberMenuState(mem),
      details = state.details;
    state.recordPosition = 0;
    state.portrait =
      state.runnerIndex === 0 && jakeState(mem).alternatePortrait
        ? JAKE_ALTERNATE_PORTRAIT_DIALOG
        : details.portrait;
    state.datajack = details.datajack ? WORD_MASK : 0;
    memberMenuState(mem).endWord = 0;
    display.opening.left = STATUS_WINDOW_SHAPE.left;
    display.opening.top = STATUS_WINDOW_SHAPE.top;
    display.opening.columns = STATUS_WINDOW_SHAPE.columns;
    display.opening.rows = STATUS_WINDOW_SHAPE.rows;
    display.opening.attributes = 0;
  };
  yield* openWindow(h, events);
  yield () => {
    memberMenuState(mem).window = display.argument;
    const doubled = memberMenuState(mem).stats.magic << 1;
    display.maximumMagic = (doubled << MAGIC_SCALE_SHIFT) + doubled;
  };
  for (const attribute of memberMenuContent(mem).attributes) {
    yield () => {
      display.value = STATUS_ROWS.labelColumn;
      display.text.cursorRowArgument = attribute.row;
    };
    yield* segmentSequence(() => setTextCursor(h));
    yield* text(attribute.text);
    yield* cursor(STATUS_LAYOUT.valueColumn);
    yield* number(() => {
      const state = memberMenuState(mem),
        value = state.stats[attribute.field];
      state.recordPosition += attribute.field === 'strength' ? 2 : 1;
      return value;
    });
  }
  yield* cursor(STATUS_ROWS.countColumn, STATUS_ROWS.stateCountRow);
  yield* number(() => memberMenuState(mem).health);
  yield* text(TEXT_SLASH);
  yield* number(() => {
    const state = memberMenuState(mem),
      value = state.stats.maxHealth;
    state.recordPosition++;
    return value;
  });
  yield* cursor(STATUS_ROWS.countColumn, STATUS_ROWS.magicRow);
  yield* number(() => memberMenuState(mem).resources.magicPoints);
  yield* text(TEXT_SLASH);
  yield* number(() => display.maximumMagic);
  let jake;
  yield () => {
    jake = memberMenuState(mem).number === JAKE_OBJECT_NUMBER;
  };
  if (jake) {
    yield* cursor(STATUS_ROWS.labelColumn, STATUS_ROWS.karmaRow);
    yield* text(TEXT_KARMA);
    yield* cursor(STATUS_LAYOUT.valueColumn);
    yield* number(() => display.karma >>> KARMA_SHIFT);
    yield* cursor(STATUS_ROWS.labelColumn, STATUS_ROWS.moneyRow);
    yield* text(TEXT_MONEY);
    yield* cursor(STATUS_LAYOUT.valueColumn);
    yield () => {
      display.value = display.fundsLow;
      display.high = display.fundsHigh;
    };
    yield* decimalNumber(h, events, renderBuffer);
    yield* cursor(STATUS_ROWS.labelColumn, STATUS_ROWS.spellLabelRow);
    yield* text(TEXT_SPELL);
  }
  yield* cursor(STATUS_ROWS.labelColumn, STATUS_ROWS.weaponLabelRow);
  yield* text(TEXT_WEAPON);
  yield* cursor(STATUS_ROWS.labelColumn, STATUS_ROWS.armourLabelRow);
  yield* text(TEXT_ARMOUR);
  yield* equipmentRows(h, events, renderBuffer);
  yield* memberPortrait(h, events);

  let direct;
  yield () => {
    direct = memberMenuState(mem).itemsAtOnce !== 0;
    if (direct) return;
    const window = translatedMenuWindow(h.a.mem);
    display.opening.left = window.left;
    display.opening.top = window.top;
    display.opening.columns = window.columns;
    display.opening.rows = window.rows;
    display.opening.attributes = 0;
  };
  if (!direct) {
    yield* openWindow(h, events);
    yield () => (memberMenuState(mem).menuWindow = display.argument);
  }
  for (;;) {
    let chosen, close;
    yield () => {
      if (direct) {
        chosen = FIRST_SUBMENU;
        return;
      }
      close = memberMenuState(mem).itemsAtOnce !== 0;
      if (close) return;
      display.argument = memberMenuState(mem).menuWindow;
      display.value = MENU_COLUMN;
      display.high = 0;
      display.visibleRows = MENU_WINDOW.visibleRows;
      display.list = STATUS_MENU_ITEMS;
      display.listBank = CODE_BANK;
    };
    if (close) return yield* closeSequence(h, events);
    if (!direct) {
      yield* chooseFromMenu(h, events, renderBuffer, MENU);
      yield () => {
        chosen = display.argument;
      };
      if (chosen === 0 || negative(chosen)) break;
    }
    direct = false;
    let submenuSequence;
    yield () => {
      const offset = (chosen << 1) & WORD_MASK;
      const submenu = CODE_BANK_BASE | dataBankWord(mem, SUBMENUS, offset);
      if (Object.hasOwn(ITEM_ENTRIES, submenu))
        submenuSequence = itemMenu(h, events, submenu, renderBuffer);
      else if (submenu === STATUS_ENTRY)
        submenuSequence = spellMenu(h, events, STATUS_ENTRY, renderBuffer);
      else if (submenu === SKILLS_MENU) submenuSequence = skills(h, events, renderBuffer);
      else if (submenu === NOTES_MENU) submenuSequence = notes(h, events, renderBuffer);
      else taskStop('task_ea6e_submenu_open', { pc: 0x80ecea, x: offset, target: submenu });
    };
    // JSR ECEA, whose JMP (ED2E,X) runs the submenu; the lifted submenus run without the
    // JSR frame.
    yield* submenuSequence;
    let ended;
    yield () => {
      ended = memberMenuState(mem).endWord !== 0;
    };
    if (ended) break;
  }
  yield () => (display.argument = memberMenuState(mem).menuWindow);
  yield* releaseWindowSequence(h, events);
  return yield* closeSequence(h, events);
}
// Compatibility entry for script and player-control callers.
export function* statusScreenSequence(
  h,
  events,
  entry = NATIVE_ENTRY,
  renderBuffer = drawTextBuffer,
) {
  yield* statusScreen(h, events, entry, renderBuffer);
}

// Close the portrait and status window, clear the active mark and restore sound.
function* closeSequence(h, events) {
  const { mem } = h.a,
    display = statusDisplayState(mem);
  yield* closeDialog(h, events);
  yield () => (display.argument = memberMenuState(mem).window);
  yield* releaseWindowSequence(h, events);
  yield () => {
    memberMenuState(mem).active = 0;
  };
  yield () => sendApuCommandInPlace(h, APU_COMMAND_VOLUME_TARGET, FULL_VOLUME);
}
