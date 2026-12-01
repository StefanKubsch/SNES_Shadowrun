import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_PROFILES } from '../src/browser/audio-profiles.mjs';
import { DSP_SAMPLE_RATE, PalAudioOutput } from '../src/browser/audio-output.mjs';
import { audioFrequencyResponse } from '../src/browser/audio-frequency-response.mjs';

test('chart curves match the actual processed impulse for every audio profile', () => {
  const frequencies = [20, 1000, 15000, 16000];
  for (const id of Object.keys(AUDIO_PROFILES)) {
    const left = new Float64Array(8 * DSP_SAMPLE_RATE),
      right = new Float64Array(left.length);
    left[0] = 1;
    new PalAudioOutput(id).process(left, right);
    const chart = audioFrequencyResponse(id, frequencies);
    for (const [index, hz] of frequencies.entries()) {
      let re = 0,
        im = 0;
      for (let i = 0; i < left.length; i++) {
        const angle = (2 * Math.PI * hz * i) / DSP_SAMPLE_RATE;
        re += left[i] * Math.cos(angle);
        im -= left[i] * Math.sin(angle);
      }
      const actualDb = 20 * Math.log10(Math.hypot(re, im));
      assert.ok(Math.abs(chart[index] - actualDb) < 1e-5, `${id}, ${hz} Hz`);
    }
  }
});

test('chart rejects frequencies beyond the native audio range', () => {
  for (const frequency of [0, -20, 16001, NaN, Infinity])
    assert.throws(() => audioFrequencyResponse(undefined, [frequency]), RangeError);
});
