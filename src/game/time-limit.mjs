// Count down the Cortex bomb, display remaining hours and play warning sounds.
import { NATIVE_TEXT } from '../data/native-texts.mjs';
import { textReference } from '../content/texts.mjs';
import { mainLoopState } from '../state/main-loop.mjs';
import { segmentSequence } from '../system/sequence-runner.mjs';
import { showNotice } from './notice-show.mjs';
import { setTextCursor, printNumber } from './window-text.mjs';
import { printText } from './text-print.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { playSoundEffect } from '../system/sound-effects.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const FRAMES_PER_HOUR = 0xdd4,
  NOTICE = Object.freeze({ left: 8, top: 2, columns: 0x11, rows: 4, text: 4, frames: 0xb4 }),
  WARNING_FAST_BELOW = 0xe10,
  WARNING_FAST_MASK = 0x1f,
  WARNING_SLOW_MASK = 0x3f,
  WARNING_SOUND = 0x26,
  WARNING_LEVEL = BYTE_MASK,
  WARNING_VOICES = 7,
  NO_OBJECT = WORD_MASK;
// Count the time limit down (80:E270), a sequence for a native call continuation:
// h the main loop's access (direct page 0, data bank 80), events its frame events,
// renderBuffer its text-buffer renderer sequence. The main loop runs it without its JSR
// frame; the RTS form for register-level callers is timeLimitJsr in
// tools/register-forms/jsr-forms.mjs.
export function* timeLimitSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = mainLoopState(mem);
  let path = 'return';
  yield () => {
    const hours = state.timer.hours,
      frames = state.timer.frames;
    if (hours & WORD_SIGN || (hours | frames) === 0) return;
    if (frames === 0) {
      state.timer.frames = FRAMES_PER_HOUR;
      state.windows.opening.left = NOTICE.left;
      state.windows.opening.top = NOTICE.top;
      state.windows.opening.columns = NOTICE.columns;
      state.windows.opening.rows = NOTICE.rows;
      state.windows.opening.palette = 0;
      state.notices.textNumber = NOTICE.text;
      state.notices.frames = NOTICE.frames;
      path = 'notice';
      return;
    }
    const left = frames - 1;
    state.timer.frames = left;
    const fast = hours === 0 && left < WARNING_FAST_BELOW;
    if (left & (fast ? WARNING_FAST_MASK : WARNING_SLOW_MASK)) return;
    state.windows.windowArgument = NO_OBJECT;
    state.sound.level = WARNING_LEVEL;
    state.sound.voices = WARNING_VOICES;
    state.sound.effect = WARNING_SOUND;
    playSoundEffect(mem, accessorPort(h.a), {
      object: NO_OBJECT,
      effect: WARNING_SOUND,
      level: WARNING_LEVEL,
      voices: WARNING_VOICES,
    });
  };
  if (path === 'notice') {
    const shown = {};
    yield* showNotice(h, events, renderBuffer, shown);
    yield () => {
      state.windows.windowArgument = shown.window;
      state.windows.valueArgument = 0;
      state.windows.cursorRowArgument = 0;
    };
    yield* segmentSequence(() => setTextCursor(h));
    yield () => {
      const hours = state.timer.hours;
      state.windows.valueArgument = hours;
      state.timer.hours = (hours - 1) & WORD_MASK;
    };
    yield* printNumber(h, events, renderBuffer);
    yield () =>
      (state.windows.valueArgument = textReference(
        h.a.mem,
        state.timer.hours ? NATIVE_TEXT.hours : NATIVE_TEXT.lastHour,
      ));
    yield* printText(h, events, renderBuffer);
  }
}

// The hours a script's time limit starts with.
const START_HOURS = 29,
  // A script's truth value.
  TRUE = WORD_MASK;

// 80:E255: start the time limit (29 hours, a full hour of frames).
export function startTimeLimit(mem) {
  const state = mainLoopState(mem);
  state.timer.frames = FRAMES_PER_HOUR;
  state.timer.hours = START_HOURS;
}
// 80:E24E: stop the time limit (the hours FFFF; the frames stay).
export function stopTimeLimit(mem) {
  mainLoopState(mem).timer.hours = WORD_MASK;
}
// 80:E262: TRUE while the hours or the frames are nonzero, else 0.
export const timeLimitRunning = (mem) =>
  mainLoopState(mem).timer.frames | mainLoopState(mem).timer.hours ? TRUE : 0;
