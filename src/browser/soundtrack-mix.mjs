import { SampleQueue } from './sample-queue.mjs';
import { RENDER_QUANTUM } from './audio-output.mjs';

const SOUNDTRACK_MIX_STEP = 1 / 640;
class SoundtrackMix {
  constructor() {
    this.effectsQueue = new SampleQueue();
    this.tribute = false;
    this.tributeMix = 0;
    this.effectsLeft = new Float32Array(RENDER_QUANTUM);
    this.effectsRight = new Float32Array(RENDER_QUANTUM);
  }
  receive(data, queue) {
    if (data?.original instanceof Int16Array && data?.effects instanceof Int16Array) {
      queue.push(data.original);
      this.effectsQueue.push(data.effects);
    } else if (data?.command === 'tribute-active') this.tribute = data.active === true;
  }
  mix(left, r, rate) {
    this.effectsQueue.rate = rate;
    if (this.effectsLeft.length !== left.length) {
      this.effectsLeft = new Float32Array(left.length);
      this.effectsRight = new Float32Array(left.length);
    }
    this.effectsQueue.fill(this.effectsLeft, this.effectsRight);
    const target = this.tribute ? 1 : 0;
    for (let i = 0; i < left.length; i++) {
      this.tributeMix += Math.max(
        -SOUNDTRACK_MIX_STEP,
        Math.min(SOUNDTRACK_MIX_STEP, target - this.tributeMix),
      );
      left[i] += this.tributeMix * (this.effectsLeft[i] - left[i]);
      r[i] += this.tributeMix * (this.effectsRight[i] - r[i]);
    }
  }
  report() {
    return { tributeActive: this.tribute };
  }
}

export const createSoundtrackMix = () => new SoundtrackMix();
