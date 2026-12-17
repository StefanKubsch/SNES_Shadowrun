import test from 'node:test';
import assert from 'node:assert/strict';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { askYesNoSequence } from '../src/game/yes-no-question.mjs';
import { confirmationState } from '../src/state/confirmation.mjs';
import { windowState } from '../src/state/windows.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import * as W from './original-wram.mjs';

for (const [name, inputs, expected] of [
  ['yes', [W.PAD_B], 0xffff],
  ['yes with Y', [W.PAD_Y], 0xffff],
  ['no', [W.PAD_DOWN, 0, W.PAD_B], 0],
  ['cancel', [W.PAD_SELECT], 0],
])
  test(`confirmation ${name} survives window release`, () => {
    const { mem, h, events, put, render } = textWindowSide();
    detachWindowsText(mem.wram);
    detachFrontend(mem.wram);
    put(W.WINDOW_ACTIVE, 0xffff);
    put(W.PAD_PREVIOUS, 0);
    const state = confirmationState(mem);
    state.opening.left = 10;
    state.opening.top = 8;
    const service = events.interrupts.textWait;
    let frames = 0,
      overwritten = 0;
    events.interrupts.textWait = (...args) => {
      if (args[2] === 'counterWord') {
        assert.ok(frames < inputs.length, 'bounded question input');
        put(W.PAD_HELD, inputs[frames++]);
        put(W.RANDOM_STATE, mem.read16(W.RANDOM_STATE) + 1);
        return true;
      }
      if (frames === inputs.length && args[2] === 'textMap') {
        state.result = 0x7777;
        overwritten++;
      }
      return service(...args);
    };
    const runner = new SequenceRunner(askYesNoSequence(h, events, render));
    runner.run(20000);
    assert.equal(runner.done, true);
    assert.equal(frames, inputs.length);
    assert.equal(overwritten, 1);
    assert.equal(state.result, expected);
    assert.equal(windowState(mem.wram, state.window).active, 0);
    assert.equal(mem.read16(W.WINDOW_ACTIVE), 0xffff);
  });
