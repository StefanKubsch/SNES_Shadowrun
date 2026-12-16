import { drawTextBuffer } from '../src/game/text-draw.mjs';
import assert from 'node:assert/strict';
import { setTextCursorRoutine, printNumberSequence } from './register-forms/window-text.mjs';
import { printTextSequence } from './register-forms/text-print.mjs';
import { frameWaitJsl as frameWaitCallSequence } from './register-forms/jsr-forms.mjs';
import { runPadPresses } from './register-forms/input-routines.mjs';
import { playSoundEffectJsr } from './register-forms/jsr-forms.mjs';
import {
  NativeCallContinuation,
  NATIVE_CALL_CONTINUATIONS,
  segmentSequence,
} from './register-forms/native-call-continuation.mjs';
import { textWindowSide, finishTextWindow } from './text-window-caller-harness.mjs';
import * as W from './original-wram.mjs';
import { WORD_MASK } from '../src/constants/bits.mjs';
const MENU_SOUND_INDEX = 0x4c;

export function compareRun(
  sequence,
  direct,
  prepare,
  budget,
  pads = [],
  realDrawing = false,
  configure = () => {},
) {
  const side = textWindowSide(),
    { h, a, mem, events, put } = side;
  put(W.WINDOW_ACTIVE, WORD_MASK);
  put(W.SOUND_LOADED_SET, mem.read16(0x80c4b3 + MENU_SOUND_INDEX));
  const serviceUpload = events.interrupts.textWait;
  let input = 0;
  events.interrupts.textWait = (callee, frameEvents, status, pc) => {
    if (pc !== 0x81b0a9) return serviceUpload(callee, frameEvents, status, pc);
    assert.ok(input < pads.length, 'bounded menu input');
    put(W.PAD_HELD, pads[input++]);
    put(W.RANDOM_STATE, mem.read16(W.RANDOM_STATE) + 1);
    return true;
  };
  const routines = new Map([
      [0x809e1a, runPadPresses],
      [0x80c46e, playSoundEffectJsr],
    ]),
    bindings = [];
  function bind(target, body) {
    const run = () => assert.fail('callee requires continuation');
    routines.set(target, run);
    bindings.push(run);
    NATIVE_CALL_CONTINUATIONS.set(run, {
      run,
      create: () => new NativeCallContinuation(a, body()),
    });
  }
  // Keep the fixture's live wait independent of register-level factories installed
  // by scene imports for the same target.
  bind(0x81b0a1, () => frameWaitCallSequence(h, events));
  bind(0x80faac, () => segmentSequence(() => setTextCursorRoutine(h)));
  bind(0x80fe69, () => printTextSequence(h, events, routines));
  bind(0x80fd80, () => printNumberSequence(h, events, routines));
  bind(0x80fb39, () => side.render(h, events));
  if (realDrawing) side.render = drawTextBuffer;
  const finish =
    configure({ ...side, routines, bind, remainingInput: () => pads.length - input }) ??
    ((result) => result);
  prepare(side);
  try {
    const result = finishTextWindow(
      side,
      sequence(h, events, direct ? (realDrawing ? undefined : side.render) : routines),
      budget,
    );
    return finish({ ...result, input });
  } finally {
    for (const run of bindings) NATIVE_CALL_CONTINUATIONS.delete(run);
  }
}
