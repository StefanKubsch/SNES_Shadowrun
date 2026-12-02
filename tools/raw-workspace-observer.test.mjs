import test from 'node:test';
import assert from 'node:assert/strict';
import { observeRawWorkspace, readStateByte, writeStateByte } from '../src/state/objects.mjs';
import { detachAudioWork } from '../src/state/audio-work.mjs';
import * as W from '../src/data/wram.mjs';
import { blankMemory } from './state-storage-contract.mjs';

test('the raw workspace observer sees only bytes no detached owner holds', () => {
  const { wram } = blankMemory(),
    seen = [];
  const stop = observeRawWorkspace((store, at, write) => seen.push([store === wram, at, write]));
  try {
    readStateByte(wram, W.MUSIC);
    detachAudioWork(wram);
    readStateByte(wram, W.MUSIC);
    writeStateByte(wram, W.MUSIC, 1);
    writeStateByte(wram, 0xff, 2);
    readStateByte(wram, 0xff);
  } finally {
    stop();
  }
  readStateByte(wram, 0xff);
  assert.deepEqual(seen, [
    [true, W.MUSIC, false],
    [true, 0xff, true],
    [true, 0xff, false],
  ]);
});
