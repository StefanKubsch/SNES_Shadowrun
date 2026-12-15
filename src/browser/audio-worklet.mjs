// Queue the native DSP's 32 kHz L/R pairs with their effects bus, weight music and
// effects (audio-mix.mjs), apply the PAL 1CHIP output approximation, add the
// Tribute recordings from the node's input, then the master volume as an ideal
// amplifier and the output limiter (docs/AUDIO-OUTPUT.md, "Volume controls").
// Reports native played, silent and dropped pair counts, the underruns and the
// current prebuffer (src/browser/sample-queue.mjs).
import { SampleQueue } from './sample-queue.mjs';
import { AudioPlaybackOutput, RENDER_QUANTUM } from './audio-output.mjs';
import { AUDIO_PROFILES } from './audio-profiles.mjs';
import { BusMix, GainGlide } from './audio-mix.mjs';
import { PeakLimiter } from './audio-limiter.mjs';

class SnesAudio extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const settings = options.processorOptions ?? {},
      gains = settings.volume ?? {};
    this.queue = new SampleQueue();
    this.buses = new BusMix(sampleRate, gains);
    this.output = new AudioPlaybackOutput({
      enabled: settings.analogEnabled !== false,
      profile: settings.audioProfile,
      sampleRate,
    });
    this.master = new GainGlide(sampleRate, gains.master ?? 1);
    this.limiter = new PeakLimiter(sampleRate);
    this.monoScratch = new Float32Array(RENDER_QUANTUM);
    this.reported = 0;
    // Display-locked pacing (frame-pacing.mjs): playback follows the frame clock.
    this.rateControl = false;
    this.port.onmessage = ({ data }) => {
      if (this.buses.receive(data, this.queue)) return;
      if (data?.command === 'rate-control') this.rateControl = data.enabled === true;
      else if (data?.command === 'analog-filter' && typeof data.enabled === 'boolean')
        this.output.setEnabled(data.enabled);
      else if (data?.command === 'audio-profile' && Object.hasOwn(AUDIO_PROFILES, data.profile))
        this.output.setProfile(data.profile);
      else if (data?.command === 'volume') {
        this.buses.setGains(data);
        if (Number.isFinite(data.master) && data.master >= 0) this.master.target = data.master;
      }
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
    this.buses.mix(left, r, this.queue.rate);
    this.output.process(left, r);
    // The Tribute recordings bypass the circuit; their gain carries the headroom.
    const [tributeLeft, tributeRight = tributeLeft] = inputs[0] ?? [];
    for (let i = 0; i < left.length; i++) {
      const master = this.master.next();
      let l = left[i],
        rr = r[i];
      if (tributeLeft) {
        l += tributeLeft[i];
        rr += tributeRight[i];
      }
      left[i] = master === 1 ? l : l * master;
      r[i] = master === 1 ? rr : rr * master;
    }
    this.limiter.process(left, r);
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
        limited: this.limiter.limited,
        ...this.buses.report(),
      });
    }
    return true;
  }
}
registerProcessor('snes-audio', SnesAudio);
