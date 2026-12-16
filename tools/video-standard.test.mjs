// The 50/60 Hz switch (src/constants/video-standard.mjs, docs/VIDEO-STANDARD.md):
// NTSC timing constants, fractional audio time per picture, the PAL flag the
// title reads, the live switch and its recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { NTSC, PAL, videoStandard } from '../src/constants/video-standard.mjs';
import { Apu } from '../src/platform/audio/apu.mjs';
import { counterBytes } from '../src/platform/devices.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { startMenuWaiting } from '../src/game/credits.mjs';
import { usTitleArrangement } from '../src/platform/audio/title-arrangement.mjs';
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
// positions earlier with the European end values (title.mjs); with the switch at
// 60 Hz the PPU reports NTSC and the title takes the US cartridge's end values,
// one music beat (about two seconds) later than the European ones would end it.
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
  assert.deepEqual([pal.nmis, ntsc.nmis], [3274, 3442], 'start menu picture at 50 and 60 Hz');
});

// The console loads with the NMI disabled before the prologue (the title's sound
// directory, then the prologue's font and text) and between the prologue and the city
// (the intro screen, then a wait for the next beat of the title song): black screens.
// The lag-free model plays that time as idle pictures of the current (blank) picture.
// Mesen2 2.2.1 shows 177 and 37 black frames on the European cartridge at 50 Hz and
// 192 and 94 on the US cartridge at 60 Hz; the port's pauses are its idle pictures
// plus the black NMI pictures around them.
function blackPauses(video) {
  const idle = [0, 0];
  const game = new LiveGame(cartridge, {
    counter: counterBytes(0x2468ace),
    video,
    onIdlePicture: () => {
      if (game.nmis < 1000) idle[0]++;
      else if (game.nmis >= 1400) idle[1]++;
    },
  });
  while (game.nmis < 1500) game.step();
  return idle;
}
test('the black pauses before and after the prologue last as on the console', () => {
  assert.deepEqual(
    [blackPauses('pal'), blackPauses('ntsc')],
    [
      [67, 35],
      [80, 94],
    ],
  );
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

// At 60 Hz the title song takes the US cartridge's track lists (Mesen2 2.2.1, ARAM after
// the title upload): three entries fewer per track, two new patterns in track 1.
test('at 60 Hz the title song plays the US track lists', () => {
  const title = cartridge.gameContent.soundDirectories.find((d) => d.number === 3).base;
  const trackLists = (list) => {
    const aram = new Uint8Array(0x10000);
    let at = list.destination;
    for (const c of list.chunks)
      if (c.bytes) aram.set(c.bytes, (at += c.bytes.length) - c.bytes.length);
      else at += 2 * c.fill;
    const word = (k) => aram[k] | (aram[k + 1] << 8);
    return Array.from({ length: 8 }, (_, t) => {
      const entries = [];
      for (let k = word(0x767d + 2 * t); word(k); k += 2) entries.push(word(k));
      return entries;
    });
  };
  const europe = trackLists(title),
    us = trackLists(usTitleArrangement(title));
  assert.deepEqual(
    europe.map((l) => l.length),
    [26, 28, 27, 25, 27, 26, 27, 27],
  );
  assert.deepEqual(
    us.map((l) => l.length),
    [23, 25, 24, 22, 24, 23, 24, 24],
  );
  // Every US entry outside track 1's two new patterns is a European pattern.
  const known = new Set(europe.flat());
  assert.equal(us.flat().filter((p) => !known.has(p)).length, 2);
  assert.equal(usTitleArrangement(title), usTitleArrangement(title), 'built once');
});
