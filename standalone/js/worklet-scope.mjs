// The AudioWorkletGlobalScope as the audio worklet (src/browser/audio-worklet.mjs)
// sees it: AudioWorkletProcessor with its message port, registerProcessor, sampleRate
// and currentFrame. The worklet runs at the DSP rate, as the page's AudioContext does
// (start.mjs startAudio); the device's rate is the host's resampling.
import { DSP_SAMPLE_RATE } from '../../src/browser/audio-output.mjs';

const processors = new Map();
let pendingOptions = null;

globalThis.sampleRate = DSP_SAMPLE_RATE;
globalThis.currentFrame = 0;

globalThis.AudioWorkletProcessor = class AudioWorkletProcessor {
  constructor() {
    // The page side of the port: the worklet's reports (counters, limiter state).
    this.port = {
      onmessage: null,
      postMessage: (data) => {
        globalThis.__audioReport = data;
      },
    };
  }
};

globalThis.registerProcessor = (name, processor) => {
  processors.set(name, processor);
};

// An AudioWorkletNode's processor with its options.
export function createProcessor(name, options = {}) {
  const Processor = processors.get(name);
  if (!Processor) throw Error(`Unknown audio processor ${name}`);
  pendingOptions = options;
  const processor = new Processor(pendingOptions);
  pendingOptions = null;
  return processor;
}

// The frame counter after one render quantum.
export function advance(frames) {
  globalThis.currentFrame += frames;
}
