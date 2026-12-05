// The 50/60 Hz switch (src/constants/video-standard.mjs, docs/VIDEO-STANDARD.md):
// NTSC timing constants, fractional audio time per picture, the PAL flag the
// title reads, the live switch and its recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { NTSC, PAL, videoStandard } from '../src/constants/video-standard.mjs';
import { Apu } from '../src/apu/apu.mjs';
import { counterBytes } from '../src/vm/frame-events.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { startMenuWaiting } from '../src/game/credits.mjs';
import {
  Recorder,
  parseRecording,
  replayRecording,
  videoEvent,
} from '../src/browser/recording.mjs';

test('NTSC timing of the dual-oscillator switch and the nominal PAL picture', () => {
  // 315/88 * 6 MHz over 262 lines of 1364 clocks, minus 4 clocks every second picture.
  const master = (315 / 88) * 6e6,
    clocks = 1364 * 262 - 2;
  assert.ok(Math.abs(NTSC.hz - master / clocks) < 1e-9);
  assert.ok(Math.abs(NTSC.hz - 60.0988) < 1e-4);
  assert.ok(Math.abs(NTSC.samplesPerPicture - 32000 / NTSC.hz) < 1e-9);
  assert.ok(Math.abs(NTSC.pictureMs - 1000 / NTSC.hz) < 1e-9);
  assert.deepEqual([PAL.hz, PAL.pictureMs, PAL.samplesPerPicture, PAL.pal], [50, 20, 640, true]);
  assert.equal(NTSC.pal, false);
  assert.equal(videoStandard('unknown'), PAL);
});

test('audio time per picture accumulates whole samples without drift', () => {
  for (const standard of [PAL, NTSC]) {
    const apu = Object.create(Apu.prototype);
    let total = 0;
    apu.samplesPerFrame = standard.samplesPerPicture;
    apu.frameFraction = 0;
    apu.advance = (n) => {
      assert.ok(Number.isInteger(n));
      total += n;
    };
    for (let k = 1; k <= 6000; k++) {
      apu.frame();
      // Never more than one sample behind the exact audio time.
      const exact = k * standard.samplesPerPicture;
      assert.ok(total <= exact + 1e-6 && total > exact - 1, `${standard.id} picture ${k}`);
    }
  }
});

// Without input the title runs to the start menu. A PAL console ends it 0200
// positions earlier (title.mjs); with the switch at 60 Hz the PPU reports NTSC.
function titleEnd(video) {
  const game = new LiveGame(cartridge, { counter: counterBytes(0x2468ace), video });
  while (!startMenuWaiting(game)) {
    game.step();
    assert.ok(game.nmis < 20000, 'the title reaches the start menu');
  }
  return game;
}
test('at 60 Hz the title reads no PAL console and plays its full length', () => {
  const pal = titleEnd('pal'),
    ntsc = titleEnd('ntsc');
  assert.equal(pal.frames.pal, true);
  assert.equal(ntsc.frames.pal, false);
  assert.equal(ntsc.apu.samplesPerFrame, NTSC.samplesPerPicture);
  assert.ok(ntsc.nmis > pal.nmis, `title end ${pal.nmis} (PAL) vs ${ntsc.nmis} (60 Hz)`);
});

// The worker applies a requested switch at the next picture, before its audio time, and
// records it with that picture: before picture 394 the game reads no pad at all.
test('a live switch is recorded by picture and replays to the same state', () => {
  const seed = 0x13579b,
    SWITCH_AT = 200;
  const recorder = new Recorder(seed, null, undefined, undefined, 'ntsc');
  const game = new LiveGame(cartridge, {
    counter: counterBytes(seed),
    video: 'ntsc',
    pad: (k) => {
      recorder.input(k, [0, 0, 0, 0, 0]);
      return 0;
    },
    onPicture: (nmi) => {
      if (nmi !== SWITCH_AT) return;
      recorder.videoSwitch(nmi, 'pal');
      game.setVideoStandard('pal');
    },
    onFrame: (f) => recorder.frame(f.nmi, game.memory.wram),
  });
  while (game.nmis < 2100) game.step();
  assert.equal(game.videoStandard, 'pal');
  const parsed = parseRecording(JSON.stringify(recorder));
  assert.equal(parsed.video, 'ntsc');
  assert.deepEqual(parsed.videoSwitches, [[SWITCH_AT, 'pal']]);
  assert.ok(parsed.checks.length >= 2);
  const replay = replayRecording(cartridge, parsed);
  assert.equal(replay.mismatch, null);
  assert.equal(replay.game.videoStandard, 'pal');
  // Without the switch the replay differs: the switch is part of the recorded state.
  const unswitched = replayRecording(cartridge, { ...parsed, videoSwitches: [] });
  assert.equal(unswitched.game.videoStandard, 'ntsc');
  // Recordings without the fields ran at 50 Hz; a switch event of 2026-12-04 still
  // parses; unknown standards are rejected.
  const legacy = {
    ...JSON.parse(JSON.stringify(recorder)),
    video: undefined,
    videoSwitches: undefined,
    events: [[5, videoEvent('ntsc')]],
  };
  const old = parseRecording(JSON.stringify(legacy));
  assert.deepEqual([old.video, old.videoSwitches], ['pal', []]);
  for (const damaged of [{ video: 'secam' }, { videoSwitches: [[1, 'secam']] }])
    assert.throws(
      () => parseRecording(JSON.stringify({ ...legacy, ...damaged })),
      /Damaged recording/,
    );
});
