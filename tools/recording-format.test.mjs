import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { Recorder, parseRecording, replayRecording } from '../src/browser/recording.mjs';
import { STATE_SCRATCH, recordingStateHash } from '../src/storage/recording-image.mjs';
import { LiveGame } from '../src/video/live-game.mjs';

// Format 7 (user decisions 2026-12-04, 2026-12-05, 2026-12-08 and 2026-12-16) hashes the
// state without its scratch bytes and the port transport bytes, with record indices in
// place of content cursors; files of formats 1 to 6 replay their inputs, but their
// checks are not compared.
test('recordings of format 7 compare checks, formats 1 to 6 checks are not compared', () => {
  const text = JSON.stringify(new Recorder(1, null));
  assert.equal(JSON.parse(text).format, 'shadowrun-recording-7');
  const current = parseRecording(text);
  assert.equal(current.checksCompared, true);
  const wrong = [1, 2, 3, 4, 5, 6, 7, 8].map((nmi) => [nmi, 0x12345678]);
  assert.ok(replayRecording(cartridge, { ...current, checks: wrong }, { until: 8 }).mismatch);
  for (const format of [
    'recording-1',
    'recording-2',
    'recording-3',
    'recording-4',
    'recording-5',
    'recording-6',
  ]) {
    const legacy = parseRecording(text.replace('recording-7', format));
    assert.equal(legacy.checksCompared, false);
    assert.equal(
      replayRecording(cartridge, { ...legacy, checks: wrong }, { until: 8 }).mismatch,
      null,
    );
  }
});

test('the recording state hash leaves out the scratch bytes only', () => {
  const game = new LiveGame(cartridge, {}),
    wram = game.memory.wram,
    mem = game.memory,
    hash = recordingStateHash(wram);
  for (const [from] of STATE_SCRATCH)
    mem.write8(0x7e0000 + from, mem.read8(0x7e0000 + from) ^ 0xff);
  assert.equal(recordingStateHash(wram), hash);
  const [, end] = STATE_SCRATCH[0];
  mem.write8(0x7e0000 + end, mem.read8(0x7e0000 + end) ^ 0xff);
  assert.notEqual(recordingStateHash(wram), hash);
});
