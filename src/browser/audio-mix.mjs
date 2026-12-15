// Bus mix of the AudioWorklet (docs/AUDIO-OUTPUT.md, "Volume controls"). The worker
// sends the full original mix and its effects bus (src/apu/mix-buses.mjs). The music
// bus is the full mix minus the effects bus, so with music gain m and effects gain e
//   out = m * full + (e - m) * effects,
// which at m = e = 1 is the full original mix exactly and at m = e a pure gain of it.
// While the Tribute soundtrack replaces the music, m fades to 0 over 20 ms.
import { SampleQueue } from './sample-queue.mjs';
import { RENDER_QUANTUM } from './audio-output.mjs';

const TRIBUTE_FADE_STEP = 1 / 640,
  // Gain changes glide with a 10 ms time constant, as a turned potentiometer does,
  // and snap to the target when this close, so unity gain stays exact.
  GAIN_SMOOTHING_SECONDS = 0.01,
  GAIN_SNAP = 1e-7;

// One smoothed gain: per sample a first-order step towards its target.
export class GainGlide {
  constructor(sampleRate, value = 1) {
    this.step = 1 - Math.exp(-1 / (GAIN_SMOOTHING_SECONDS * sampleRate));
    this.value = value;
    this.target = value;
  }
  next() {
    if (this.value !== this.target) {
      this.value += (this.target - this.value) * this.step;
      if (Math.abs(this.target - this.value) < GAIN_SNAP) this.value = this.target;
    }
    return this.value;
  }
}

export class BusMix {
  constructor(sampleRate, { music = 1, effects = 1 } = {}) {
    this.effectsQueue = new SampleQueue();
    this.tribute = false;
    this.tributeMix = 0;
    this.music = new GainGlide(sampleRate, music);
    this.effects = new GainGlide(sampleRate, effects);
    this.effectsLeft = new Float32Array(RENDER_QUANTUM);
    this.effectsRight = new Float32Array(RENDER_QUANTUM);
  }
  // The pairs of one frame: the full mix goes to the worklet's queue, the effects
  // bus to its own queue, which follows the same fill, drop and rate decisions.
  receive(data, queue) {
    if (data?.original instanceof Int16Array && data?.effects instanceof Int16Array) {
      queue.push(data.original);
      this.effectsQueue.push(data.effects);
      return true;
    }
    if (data?.command === 'tribute-active') {
      this.tribute = data.active === true;
      return true;
    }
    return false;
  }
  setGains({ music, effects }) {
    if (Number.isFinite(music) && music >= 0) this.music.target = music;
    if (Number.isFinite(effects) && effects >= 0) this.effects.target = effects;
  }
  mix(left, right, rate) {
    this.effectsQueue.rate = rate;
    if (this.effectsLeft.length !== left.length) {
      this.effectsLeft = new Float32Array(left.length);
      this.effectsRight = new Float32Array(left.length);
    }
    this.effectsQueue.fill(this.effectsLeft, this.effectsRight);
    const target = this.tribute ? 1 : 0;
    for (let i = 0; i < left.length; i++) {
      this.tributeMix += Math.max(
        -TRIBUTE_FADE_STEP,
        Math.min(TRIBUTE_FADE_STEP, target - this.tributeMix),
      );
      const effects = this.effects.next(),
        music = this.music.next() * (1 - this.tributeMix),
        rest = effects - music;
      left[i] = music * left[i] + rest * this.effectsLeft[i];
      right[i] = music * right[i] + rest * this.effectsRight[i];
    }
  }
  report() {
    return { tributeActive: this.tribute };
  }
}
