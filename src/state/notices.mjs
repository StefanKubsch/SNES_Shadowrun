import { argumentWord } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
// Notice slots and duration share the independent window owner. Caller arguments
// and language fitting stay in this temporary bridge, outside notice game flow.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField } from './named-fields.mjs';
import { windowManagerState } from './windows.mjs';
import { fitNoticeWindow } from '../data/language.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const NOTICE_TEXT_ARGUMENT = 5,
  NOTICE_FRAMES_SLOT = 0x0c;
const states = new WeakMap();
export function noticeState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const field = (name, index = 0) =>
      indexedField(wram, WINDOW_TEXT_FIELDS, windowsText, name, index),
    // The text number is the sixth caller argument, the frames the scratch slot at 0C.
    hidden = (descriptor) => ({ ...descriptor, enumerable: false });
  const slots = Array.from({ length: WINDOW_TEXT_FIELDS.noticeWindows.count }, (_, index) =>
    Object.defineProperties(
      { index },
      { window: field('noticeWindows', index), frames: field('noticeFrames', index) },
    ),
  );
  state = Object.defineProperties(
    { slots },
    {
      effectFrames: field('noticeEffectFrames'),
      frames: hidden(scratchSlotField(wram, NOTICE_FRAMES_SLOT)),
      textNumber: hidden(argumentWord(wram, NOTICE_TEXT_ARGUMENT)),
    },
  );
  state.windows = windowManagerState(wram);
  state.opening = state.windows.opening;
  for (const [name, owner, key] of [
    ['window', state.windows, 'windowArgument'],
    ['text', state.windows, 'valueArgument'],
    ['attributes', state.opening, 'attributes'],
    ['palette', state.opening, 'palette'],
  ])
    Object.defineProperty(state, name, {
      get: () => owner[key],
      set(value) {
        owner[key] = value;
      },
    });
  state.fitWindow = (memory) => fitNoticeWindow(memory, state);
  state.resetWindows = () => {
    for (const slot of slots) slot.window = WORD_MASK;
  };
  state.chooseSlot = () => {
    let minimum = WORD_MASK,
      fewest;
    for (let index = slots.length - 1; index >= 0; index--) {
      if (slots[index].window & WORD_SIGN) return index;
      if (minimum >= slots[index].frames) {
        minimum = slots[index].frames;
        fewest = index;
      }
    }
    return fewest;
  };
  states.set(wram, state);
  return state;
}
