// Queue the native DSP's 32 kHz L/R pairs, apply the PAL 1CHIP output
// approximation and report native played, silent and dropped pair counts, the
// underruns and the current prebuffer (src/browser/sample-queue.mjs).
import { SampleQueue } from './sample-queue.mjs';
import { AudioPlaybackOutput, RENDER_QUANTUM } from './audio-output.mjs';
import { AUDIO_PROFILES } from './audio-profiles.mjs';

import { createSoundtrackMix } from './soundtrack-mix.mjs';

class SnesAudio extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.queue = new SampleQueue();
    this.soundtrack = createSoundtrackMix();
    this.output = new AudioPlaybackOutput({
      enabled: options.processorOptions?.analogEnabled !== false,
      profile: options.processorOptions?.audioProfile,
      sampleRate,
    });
    this.monoScratch = new Float32Array(RENDER_QUANTUM);
    this.reported = 0;
    // Display-locked pacing (frame-pacing.mjs): playback follows the frame clock.
    this.rateControl = false;
    this.port.onmessage = ({ data }) => {
      if (data instanceof Int16Array) this.queue.push(data);
      else if (data?.command === 'rate-control') this.rateControl = data.enabled === true;
      else if (data?.command === 'analog-filter' && typeof data.enabled === 'boolean')
        this.output.setEnabled(data.enabled);
      else if (data?.command === 'audio-profile' && Object.hasOwn(AUDIO_PROFILES, data.profile))
        this.output.setProfile(data.profile);
      else this.soundtrack?.receive(data, this.queue);
    };
  }
  process(inputs, outputs) {
    const [left, right] = outputs[0];
    if (!left) return true;
    if (this.monoScratch.length !== left.length) this.monoScratch = new Float32Array(left.length);
    const r = right ?? this.monoScratch;
    if (this.rateControl) this.queue.control(left.length, sampleRate);
    else this.queue.rate = 1;
    this.queue.fill(left, r);
    this.soundtrack?.mix(left, r, this.queue.rate);
    this.output.process(left, r);
    if (currentFrame - this.reported >= sampleRate / 2) {
      this.reported = currentFrame;
      const { played, silent, dropped, underruns, prebuffer } = this.queue;
      this.port.postMessage({
        played,
        silent,
        dropped,
        underruns,
        prebuffer,
        rate: this.queue.rate,
        analogEnabled: this.output.enabled,
        audioProfile: this.output.circuit.definition?.id ?? 'custom',
        presentationGain: this.output.presentationGain,
        ...this.soundtrack?.report(),
      });
    }
    return true;
  }
}
registerProcessor('snes-audio', SnesAudio);
