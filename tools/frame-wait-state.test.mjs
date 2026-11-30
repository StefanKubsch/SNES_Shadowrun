import test from 'node:test';
import assert from 'node:assert/strict';
import { frameControlState } from '../src/state/frame-control.mjs';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { waitForFrame, waitForCounterWord } from '../src/system/frame-wait.mjs';
import { serviceTextWait } from '../src/game/instant-text.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { LagFreeFrames } from '../src/vm/frame-events.mjs';
import { WAIT_RETURNED, WAIT_PAUSED } from '../src/system/native-wait-continuation.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    if (detached) {
      detachFrontend(wram);
      detachWindowsText(wram);
    }
    return { wram, state: frameControlState(wram) };
  };
  test(
    'frame waits distinguish high-byte changes and capture on execution (' + detached + ')',
    () => {
      for (const word of [false, true]) {
        const { wram, state } = fixture(),
          frames = new LagFreeFrames({ nmitimen: 0x81 });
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
    },
  );
  test(
    'disabled frame wait polls byte-wide blank state without frame dispatch (' + detached + ')',
    () => {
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
    },
  );
  test(
    'instant text preserves callback bus path, early gating and failure cleanup (' + detached + ')',
    () => {
      const { wram } = fixture(),
        requests = frameJobsState(wram),
        reads = [],
        frames = { inNmi: false, nmitimen: 0x80, nmis: 7, audioSamples: 9 };
      let pointer = 0xc152,
        bank = 0x80;
      const mem = {
          wram,
          read16Bank0(address) {
            reads.push(['word', address]);
            return pointer;
          },
          read8(address) {
            reads.push(['byte', address]);
            return bank;
          },
        },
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
        frames.nmitimen = enabled;
        assert.equal(serviceTextWait(frames, h, {}, status, pc), false);
      }
      assert.deepEqual(reads, []);
      frames.inNmi = false;
      frames.nmitimen = 0x80;
      for (const target of [
        [0xc151, 0x80],
        [0xc152, 0x81],
      ]) {
        [pointer, bank] = target;
        assert.equal(serviceTextWait(frames, h, {}, 0, 0x81acb2), false);
      }
      pointer = 0xc152;
      bank = 0x80;
      reads.length = 0;
      requests.bufferReadback = 1;
      assert.throws(() => serviceTextWait(frames, h, {}, 0, 0x81acb2), /output failed/);
      assert.deepEqual(reads, [
        ['word', 0x6e],
        ['byte', 0x70],
      ]);
      assert.equal(frames.inNmi, false);
      assert.equal(requests.bufferReadback, 1);
      video.readVramToWram = () => {
        assert.equal(frames.inNmi, true);
      };
      assert.equal(serviceTextWait(frames, h, {}, 0, 0x81acb2), true);
      assert.equal(requests.bufferReadback, 0);
      assert.deepEqual([frames.inNmi, frames.nmis, frames.audioSamples], [false, 7, 9]);
    },
  );
}
