import assert from 'node:assert/strict';
import { textWindowSide, finishTextWindow } from './text-window-caller-harness.mjs';
import * as W from './original-wram.mjs';
import { WORD_MASK } from '../src/constants/bits.mjs';
const MENU_SOUND_INDEX = 0x4c;

// Runs a lifted menu sequence on a text window side: each menu input wait reads the next
// of `pads`, and text uploads are serviced by the side.
export function compareRun(sequence, prepare, budget, pads = []) {
  const side = textWindowSide(),
    { h, mem, events, put } = side;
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
  prepare(side);
  return { ...finishTextWindow(side, sequence(h, events, side.render), budget), input };
}
