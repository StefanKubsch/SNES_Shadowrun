// The sequencer (src/audio/sequencer.mjs) against the game's sound driver, sample for
// sample on the full request schedule of tools/sound-apu-schedule.mjs: the live boot
// (logo, intro, title, new game, first room) and the synthetic requests (all songs,
// sample sets and sounds, the synthetic song, the volume and voice requests, the title
// set with its silent sound 2E and the US arrangement). The reference is the native
// driver, which equals the original SPC700 instructions on the same schedule
// (tools/sound-apu.test.mjs), with one driver pass per request (docs/READABLE-GAME.md,
// part B rule 3). Both play on the mixer; also the music beat is compared every frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Apu } from '../src/platform/audio/apu.mjs';
import { Sequencer, VIBRATO_SINE } from '../src/audio/sequencer.mjs';
import {
  bootRequests,
  syntheticRequests,
  playRequests,
  playSequencer,
  sequencerSets,
  soundContent,
  syntheticLayout,
} from './sound-apu-schedule.mjs';
import { readFileSync } from 'node:fs';

test('the vibrato sine equals the driver table', () => {
  const driver = JSON.parse(readFileSync(new URL('../assets/vm-spc-driver.json', import.meta.url)));
  assert.deepEqual([...VIBRATO_SINE], driver.vibrato_sine);
});

test('the sequencer plays the full schedule sample for sample like the driver', () => {
  const apu = new Apu(),
    sequencer = new Sequencer(sequencerSets()),
    content = soundContent([syntheticLayout()]);
  apu.enableOutput(64);
  sequencer.enableOutput(64);
  let frame = 0;
  for (const schedule of [bootRequests(), syntheticRequests()])
    for (const event of schedule) {
      playRequests([apu], [event], content);
      playSequencer(sequencer, [event]);
      if (event[0] !== 'f') continue;
      const expected = apu.takeOutput(),
        actual = sequencer.takeOutput();
      if (expected.some((v, k) => v !== actual[k]) || expected.length !== actual.length)
        assert.fail(`samples differ in frame ${frame}`);
      assert.equal(sequencer.musicBeat, apu.cpuRead(2), `music beat in frame ${frame}`);
      frame++;
    }
  assert.equal(frame, 10132);
});
