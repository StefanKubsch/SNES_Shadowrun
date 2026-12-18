import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { Recorder, parseRecording, replayRecording } from '../src/browser/recording.mjs';
import { STATE_SCRATCH, recordingStateHash } from '../src/storage/recording-image.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { loadSave } from './mesen-plans.mjs';
import { saveAnywhereReachable } from '../src/game/save-anywhere.mjs';
import { describeSaveSlots } from '../src/browser/save-details.mjs';
import { gameStartupState } from '../src/state/game-start.mjs';
import { DEFAULT_GAMEPLAY } from '../src/game/bugfixes.mjs';
import { startMenuWaiting, menuCreditsRunning } from '../src/game/credits.mjs';
import {
  SRAM_SIZE_FOUR_SLOTS,
  SLOT_OFFSETS_FOUR,
  SAVED_BYTES,
  writeSaveSettings,
  readSaveSettings,
  storeSettingsChecksum,
} from '../src/storage/srm.mjs';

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

test('a session recorded from a save goes straight to the selected room', () => {
  const sram = new Uint8Array(loadSave('apartment'));
  const recorder = new Recorder(1, sram, undefined, undefined, undefined, {
    startSlot: 0,
    standaloneMenus: true,
  });
  const recording = parseRecording(JSON.stringify(recorder));
  const { game } = replayRecording(cartridge, recording, { until: 120 });
  assert.ok(saveAnywhereReachable(game));
  assert.equal(gameStartupState(game.memory.wram).room.room, describeSaveSlots(sram)[0].room);
  assert.deepEqual(describeSaveSlots(game.memory.sram), describeSaveSlots(sram));
  assert.throws(
    () => parseRecording(JSON.stringify({ ...recorder.toJSON(), startSlot: 1 })),
    /Damaged recording/,
  );
});

test('direct load can reach an extended slot and ignores legacy music-off', () => {
  const sram = new Uint8Array(SRAM_SIZE_FOUR_SLOTS);
  sram.set(loadSave('apartment'));
  sram.set(sram.subarray(0, SAVED_BYTES), SLOT_OFFSETS_FOUR[3]);
  writeSaveSettings(sram, { stereo: 0, music: 0 });
  storeSettingsChecksum(sram);
  const recording = new Recorder(
    1,
    sram,
    { ...DEFAULT_GAMEPLAY, fourSaveSlots: true },
    undefined,
    undefined,
    { startSlot: 3, standaloneMenus: true },
  );
  const { game } = replayRecording(cartridge, parseRecording(JSON.stringify(recording)), {
    until: 120,
  });
  assert.ok(saveAnywhereReachable(game));
  assert.equal(gameStartupState(game.memory.wram).room.room, describeSaveSlots(sram)[3].room);
  assert.ok(readSaveSettings(game.memory.sram).music);
  assert.equal(readSaveSettings(sram).music, 0);
});

test('standalone title navigation wraps from New Game to Credits without Options', () => {
  let game, menuAt;
  game = new LiveGame(cartridge, {
    gameplay: { ...DEFAULT_GAMEPLAY, skipIntro: true },
    standaloneMenus: true,
    pad(k) {
      if (menuAt === undefined && startMenuWaiting(game)) menuAt = k;
      if (menuAt === undefined) return 0;
      const elapsed = k - menuAt;
      return elapsed < 4 ? 0x0800 : elapsed >= 8 && elapsed < 12 ? 0x8000 : 0;
    },
  });
  while (game.nmis < 1200 && !menuCreditsRunning(game.vm)) game.step();
  assert.ok(menuCreditsRunning(game.vm));
});
