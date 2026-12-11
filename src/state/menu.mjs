// Shared menu navigation, drawing state and the legacy caller's argument bridge.
// Texts and numeric values are reread for each row, preserving overlapping lists.
import { textReference } from '../content/texts.mjs';
import { tableOrMemoryWord } from '../data/named-tables.mjs';
import { STATE_LAYOUT } from './state-layout.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { frontendState } from './frontend.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { argumentByte, argumentWord } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { windowManagerState } from './windows.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { WRAM_BANK, wramOffsetOf } from '../constants/memory-map.mjs';
const CHOICE_VALUES_WORD = 22;
const LIST_STORAGE = Object.freeze({
  member: {
    texts: STATE_LAYOUT.windowsText.listNames,
    values: STATE_LAYOUT.windowsText.listValues,
  },
  action: {
    texts: STATE_LAYOUT.windowsText.actionNames,
    values: STATE_LAYOUT.windowsText.actionHotkeys,
  },
  spell: { texts: STATE_LAYOUT.windowsText.spellChoices },
  // Choice rows are written into the topic choice words: texts from the first word,
  // values from the 23rd (the original's buffers at 154 and 180).
  choice: {
    texts: STATE_LAYOUT.windowsText.topicChoices,
    values: STATE_LAYOUT.windowsText.topicChoices + CHOICE_VALUES_WORD * 2,
  },
});
const choiceWord = (wram, address, index) =>
  indexedField(
    wram,
    WINDOW_TEXT_FIELDS,
    windowsText,
    'topicChoices',
    (address - STATE_LAYOUT.windowsText.topicChoices) / 2 + index,
  );
// The list arguments by position and the value pointer's scratch slot.
const LIST_TEXTS = 4,
  LIST_BANK = 5,
  LIST_VALUES_SLOT = 0x0c;
const states = new WeakMap();
export function navigationState(a) {
  let state = states.get(a);
  if (state) return state;
  const mem = a.mem,
    field = (name) => ownedField(mem.wram, windowsText, name),
    // The caller arguments by position, non-enumerable.
    argument = (position) => ({ ...argumentWord(mem.wram, position), enumerable: false }),
    windows = windowManagerState(mem.wram),
    descriptors = {},
    pointers = Object.defineProperties(
      {},
      {
        // The list's text pointer and its bank word are the fifth and sixth caller
        // arguments; the value pointer is the scratch slot word at 0C.
        texts: argument(LIST_TEXTS),
        values: { ...scratchSlotField(mem.wram, LIST_VALUES_SLOT), enumerable: false },
        bankWord: argument(LIST_BANK),
      },
    );
  for (const name of [
    'pageStart',
    'selection',
    'column',
    'row',
    'drawRow',
    'rowsRemaining',
    'repeatCounter',
    'navigationInput',
    'showNumbers',
    'hotkeys',
  ])
    descriptors[name] = field(name);
  for (const [name, at] of Object.entries({
    argumentColumn: 1,
    argumentRow: 2,
    visibleRows: 3,
  }))
    descriptors[name] = argument(at);
  for (const [name, argument] of Object.entries({
    window: 'windowArgument',
    argument: 'valueArgument',
  }))
    descriptors[name] = {
      get: () => windows[argument],
      set(value) {
        windows[argument] = value;
      },
    };
  descriptors.held = ownedField(mem.wram, frontendState, 'padHeld');
  descriptors.pressed = ownedField(mem.wram, frontendState, 'padPressed');
  state = Object.defineProperties({}, descriptors);
  const listBank = argumentByte(mem.wram, LIST_BANK, 0);
  // List texts and values: loaded table words, or live memory words. Lists in work memory
  // hold text references; lists in tables or the port bank hold original text ids.
  const word = (address) => tableOrMemoryWord(mem, address);
  state.textAt = (offset) => {
    const at = (pointers.texts | (listBank.get() << WORD_BITS)) + offset;
    return wramOffsetOf(at & LONG_MASK) >= 0 ? word(at) : textReference(mem, word(at));
  };
  state.valueAt = (offset) => word(((dataBankOf(a) << WORD_BITS) | pointers.values) + offset);
  state.configure = ({ window, column, row, visibleRows, items, values, storage }) => {
    const serialized = storage === 'member' || storage === 'action' || storage === 'spell',
      buffers = serialized ? LIST_STORAGE[storage] : LIST_STORAGE.choice,
      texts = buffers.texts,
      numbers = buffers.values;
    // Member, action and spell rows are already serialized, including live aliases while a
    // window opens. Read them live; rewriting a terminator would change overflow.
    if (!serialized) {
      items.forEach((item, index) => choiceWord(mem.wram, texts, index).set(item));
      choiceWord(mem.wram, texts, items.length).set(0);
    }
    if (values) {
      if (!serialized)
        values.forEach((value, index) => choiceWord(mem.wram, numbers, index).set(value));
      pointers.values = numbers;
    }
    state.window = window;
    state.argumentColumn = column;
    state.argumentRow = row;
    state.visibleRows = visibleRows;
    pointers.texts = texts;
    pointers.bankWord = WRAM_BANK;
  };
  states.set(a, state);
  return state;
}
