// The audio output chain of the standalone host: the unchanged audio worklet
// (src/browser/audio-worklet.mjs: bus mix, PAL output model, master volume, limiter)
// in the audio thread's isolate (src/audio.rs). The host pushes each picture's sound,
// renders one quantum at a time and reads how many DSP pairs have been played.
import { createProcessor, advance } from './worklet-scope.mjs';
import '../../src/browser/audio-worklet.mjs';
import { DEFAULT_AUDIO_PROFILE } from '../../src/browser/audio-profiles.mjs';
import { RENDER_QUANTUM } from '../../src/browser/audio-output.mjs';
import { VOLUME_CONTROLS, volumeDb, volumeGains } from '../../src/browser/audio-volume.mjs';

// The page's defaults (start.mjs createAudioSettings without stored choices): output
// model on, default profile, every volume at 0 dB.
const defaultLevels = Object.fromEntries(
  Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeDb(name)]),
);
const processor = createProcessor('snes-audio', {
  processorOptions: {
    analogEnabled: true,
    audioProfile: DEFAULT_AUDIO_PROFILE,
    volume: volumeGains(defaultLevels),
  },
});

const left = new Float32Array(RENDER_QUANTUM),
  right = new Float32Array(RENDER_QUANTUM),
  output = new Float32Array(RENDER_QUANTUM * 2);

// Tribute soundtrack (prepared, not part of the game yet): a source would fill one
// quantum of the recordings for the worklet's input, following the worker's music
// state, and announce itself with the worklet's 'tribute-active' command. Until then
// the input stays empty and the original music plays.
let tributeSource = null,
  musicState = null;

globalThis.__audio = {
  // Interleaved stereo of the last quantum, read by the host after render().
  output,
  quantum: RENDER_QUANTUM,
  push(original, effects) {
    processor.port.onmessage({ data: { original, effects } });
  },
  // A page command for the worklet ('volume', 'audio-profile', 'analog-filter').
  command(json) {
    processor.port.onmessage({ data: JSON.parse(json) });
  },
  // The worker's music state of the latest picture (soundtrack-session.mjs).
  music(json) {
    musicState = JSON.parse(json);
    tributeSource?.update(musicState);
  },
  render() {
    const inputs = [tributeSource?.render(RENDER_QUANTUM) ?? []];
    processor.process(inputs, [[left, right]]);
    for (let i = 0; i < RENDER_QUANTUM; i++) {
      output[2 * i] = left[i];
      output[2 * i + 1] = right[i];
    }
    advance(RENDER_QUANTUM);
  },
  // DSP pairs taken from the worklet's queue so far.
  played: () => processor.queue.played,
  // The worklet's latest report (played, silent, dropped, underruns, limiter) to the log.
  logReport() {
    globalThis.__host.log(`audio ${JSON.stringify(globalThis.__audioReport ?? {})}`);
  },
  // The queue's prebuffer in DSP pairs: the fill it starts with and, as in the page,
  // the level it is kept at (it doubles after an underrun, sample-queue.mjs).
  needed: () => processor.queue.prebuffer,
};
