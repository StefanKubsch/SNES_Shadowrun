import test from 'node:test';
import { frameCallback } from '../src/content/frame-callbacks.mjs';
import assert from 'node:assert/strict';
import { frameControlState } from '../src/state/frame-control.mjs';
import { frameRequests } from '../src/platform/frame-requests.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { waitForFrame, waitForCounterWord } from '../src/system/frame-wait.mjs';
import { serviceTextWait } from '../src/game/instant-text.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { LagFreeFrames } from '../src/vm/frame-events.mjs';
import { WAIT_RETURNED, WAIT_PAUSED } from '../src/system/native-wait-continuation.mjs';
const fixture = () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  detachWindowsText(wram);
  return { wram, state: frameControlState(wram) };
};
test('frame waits distinguish high-byte changes and capture on execution', () => {
  for (const word of [false, true]) {
    const { wram, state } = fixture(),
      frames = new LagFreeFrames({ interruptMask: 0x81 });
    state.interruptMask = 0x80;
    state.counter = 0x1200;
    let polls = 0;
    frames.textWait = (h, events, status, branch) => {
      assert.equal(branch, word ? 0x81b0a9 : 0x81eed1);
      assert.equal(status, word ? 3 : 0x23);
      if (++polls === 1) state.counterHigh++;
      else state.counterByte = 0;
      return true;
    };
    const h = { a: { mem: { wram } } },
      events = { interrupts: frames },
      sequence = word ? waitForCounterWord(h, events) : waitForFrame(h, events, {}),
      runner = new SequenceRunner(sequence);
    state.counter = 0x12ff;
    assert.equal(runner.run(0), WAIT_PAUSED);
    assert.equal(runner.run(20), WAIT_RETURNED);
    assert.equal(polls, word ? 1 : 2);
    assert.equal(state.counter, word ? 0x13ff : 0x1300);
    assert.equal(frames.nmis, 0);
  }
});
test('disabled frame wait polls byte-wide blank state without frame dispatch', () => {
  const { wram, state } = fixture(),
    raw = workspaceMemory(wram),
    reads = [];
  raw.write16Bank0(0x30, 0x8000);
  state.counter = 0xabcd;
  const samples = [0x80, 0x80, 0],
    port = {
      read(...args) {
        reads.push(args);
        return samples.shift();
      },
    };
  const runner = new SequenceRunner(waitForFrame({ a: { mem: { wram } } }, {}, port));
  assert.equal(runner.run(1), WAIT_RETURNED);
  assert.deepEqual(reads, Array(3).fill([0x4212, 1, 0x81eec2]));
  assert.equal(state.counter, 0xabcd);
});
// The callback is the frame control owner's field (step 280).
test('instant text reads the callback owner, gates early and cleans up on failure', () => {
  const { wram } = fixture(),
    requests = frameRequests(wram),
    control = frameControlState(wram),
    frames = { inNmi: false, interruptMask: 0x80, nmis: 7, audioSamples: 9 };
  control.callback = frameCallback(0x80c152);
  const mem = { wram },
    video = {
      readVramToWram() {
        assert.equal(frames.inNmi, true);
        throw new Error('output failed');
      },
    },
    h = { a: { mem, video } };
  for (const [pc, status, nested, enabled] of [
    [0, 0, false, 0x80],
    [0x81acb2, 2, false, 0x80],
    [0x81acb2, 0, true, 0x80],
    [0x81acb2, 0, false, 0],
  ]) {
    frames.inNmi = nested;
    frames.interruptMask = enabled;
    assert.equal(serviceTextWait(frames, h, {}, status, pc), false);
  }
  frames.inNmi = false;
  frames.interruptMask = 0x80;
  for (const target of [0x80c151, 0x81c152]) {
    control.callback = target;
    assert.equal(serviceTextWait(frames, h, {}, 0, 0x81acb2), false);
  }
  control.callback = frameCallback(0x80c152);
  requests.bufferReadback[0] = 1;
  assert.throws(() => serviceTextWait(frames, h, {}, 0, 0x81acb2), /output failed/);
  assert.equal(frames.inNmi, false);
  assert.equal(requests.bufferReadback[0], 1);
  video.readVramToWram = () => {
    assert.equal(frames.inNmi, true);
  };
  assert.equal(serviceTextWait(frames, h, {}, 0, 0x81acb2), true);
  assert.equal(requests.bufferReadback[0], 0);
  assert.deepEqual([frames.inNmi, frames.nmis, frames.audioSamples], [false, 7, 9]);
});
