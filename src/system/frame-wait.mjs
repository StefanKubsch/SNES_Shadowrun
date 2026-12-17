import { FRAME_INTERRUPT, frameControlState } from '../state/frame-control.mjs';
// The frame waits (lifted from 81:EEBB and 81:B0A1). 81:EEBB: with
// the frame interrupt enabled in the interrupt mask, wait until the NMI has changed the
// frame counter byte 7E:1C76; otherwise wait until the vertical blank ends (the platform's
// poll). 81:B0A1 waits for a change of the counter word.
//
// The NMI comes from the lag-free frame model (src/vm/frame-events.mjs), which
// delivers it only in a named polling loop of the original. The normal game
// dispatches frame jobs directly with the carry of the interrupted loop as a value.
// Test fixtures without frame jobs service the wait themselves (textWait); an NMI
// they leave to the frame model has no handler and stops.
import { lagFree } from '../vm/frame-events.mjs';
import { taskStop } from './task-stop.mjs';
import { WAIT_PAUSED, WAIT_RETURNED } from './native-wait-continuation.mjs';
import { waitForVblankEnd } from '../platform/interrupts.mjs';

// Both counter waits loop after a compare found the counter unchanged, which leaves
// the carry set for the frame jobs.
const COMPARE_EQUAL_CARRY = 1;

// A pause of the running native call after a frame: the live step that ran the
// frame ends there, as it ends within the polling loop of the original wait (whose
// instructions use up the step budget). Without it one step would run hundreds of
// lifted frames. The next step goes on after the pause.
class FramePause {
  work = 0;
  result = undefined;
  paused = false;
  get done() {
    return this.paused;
  }
  run() {
    if (this.paused) return WAIT_RETURNED;
    this.paused = true;
    return WAIT_PAUSED;
  }
}

// One pass of the lag-free frame model in a named wait (src/vm/frame-events.mjs, WAITS)
// whose loop condition holds: frame jobs, or audio time at a sound wait with the NMI
// disabled. carry is the carry the original loop leaves for the frame jobs. A frame
// pauses the call.
export function* nmiAtWait(h, events, wait, carry = 0) {
  const frames = lagFree(events);
  if (!frames) taskStop('frame_model_required', { wait });
  const nmis = frames.nmis;
  yield () => {
    if (frames.textWait?.(h, events, wait)) return;
    if (!frames.nmiAt(wait)) return;
    if (!events.frameJobs) taskStop('frame_jobs_required', { wait });
    frames.enterNmi();
    try {
      events.frameJobs(h.a, carry);
    } finally {
      frames.leaveNmi();
    }
  };
  if (frames.nmis !== nmis) yield { continuation: new FramePause() };
}

// A sequence (yield* waitForFrame(...)) for a native call continuation. h is the
// accessor of the running scene, events its frame events, port its hardware port.
export function* waitForFrame(h, events, port) {
  const state = frameControlState(h.a.mem.wram);
  if (!(state.interruptMask & FRAME_INTERRUPT)) {
    waitForVblankEnd(port);
    return;
  }
  const counter = state.counterByte;
  while (state.counterByte === counter)
    yield* nmiAtWait(h, events, 'counterByte', COMPARE_EQUAL_CARRY);
}

// The word wait (81:B0A1), a sequence like waitForFrame: wait until the NMI has
// changed the frame counter word 7E:1C76, whatever the interrupt mask says. Lifted
// callers read no registers (user decision 2026-11-17).
export function* waitForCounterWord(h, events) {
  const state = frameControlState(h.a.mem.wram);
  let start;
  yield () => {
    start = state.counter;
  };
  while (state.counter === start) yield* nmiAtWait(h, events, 'counterWord', COMPARE_EQUAL_CARRY);
}
