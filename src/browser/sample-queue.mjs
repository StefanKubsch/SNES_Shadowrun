// Queue of the sound output in the AudioWorklet: Int16 L/R pairs (32 kHz) from
// the worker, output as Float32 per channel. The frame clock (50 Hz from the
// display clock) and the audio clock run separately; the queue evens this out:
// it starts only with prebuffer pairs, outputs silence when empty and then
// prefills again, and above limit pairs the oldest blocks are dropped.
// Default fill levels in L/R pairs at 32 kHz: start after 40 ms, drop above 160 ms.
//
// Each break in the signal (the queue running empty, starting again, or dropping
// queued pairs) would be a step in the waveform, heard as a click. With declick
// the output carries the step as an offset that decays within a few milliseconds
// (an exponential glide from the last output value). After the queue ran empty
// while playing, the worker could not keep up (a busy page or scene change), so the
// prebuffer doubles up to 80 ms.
const PREBUFFER_PAIRS = 1280,
  LIMIT_PAIRS = 5120,
  MAX_PREBUFFER_PAIRS = 2560,
  // Offset decay per pair: a time constant of about 4 ms at 32 kHz.
  DECLICK_DECAY = 0.992;
// Int16 sample to Float32 in [-1, 1).
const INT16_SCALE = 0x8000;
// Rate control (control()): relative rate change per relative fill error, its
// limit (0.5 %, about 8.6 cents at most) and the fill smoothing time.
const RATE_GAIN = 0.005,
  RATE_LIMIT = 0.005,
  LEVEL_SMOOTHING_S = 0.5;
// Catmull-Rom cubic through p1 (t = 0) and p2 (t = 1); exactly p1 at t = 0.
// Its response at a half-pair phase is -0.07 dB at 4 kHz and -1.1 dB at 8 kHz.
const catmullRom = (p0, p1, p2, p3, t) =>
  p1 +
  0.5 * // magic-number-ok: Catmull-Rom coefficients
    t *
    (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); // magic-number-ok: Catmull-Rom coefficients
export class SampleQueue {
  constructor({
    prebuffer = PREBUFFER_PAIRS,
    limit = LIMIT_PAIRS,
    declick = true,
    maxPrebuffer = MAX_PREBUFFER_PAIRS,
  } = {}) {
    this.chunks = [];
    this.offset = 0;
    this.queued = 0;
    this.running = false;
    this.prebuffer = prebuffer;
    this.limit = limit;
    this.declick = declick;
    this.maxPrebuffer = Math.max(prebuffer, Math.min(maxPrebuffer, limit >> 1));
    this.played = 0;
    this.silent = 0;
    this.dropped = 0;
    this.underruns = 0;
    // The last output pair, the decaying offsets and a break to bridge.
    this.lastLeft = 0;
    this.lastRight = 0;
    this.offsetLeft = 0;
    this.offsetRight = 0;
    this.broken = false;
    // Rate control (control()): playback rate, the position between the
    // current and the next pair, the last consumed pair and the smoothed fill.
    this.rate = 1;
    this.phase = 0;
    this.previousLeft = 0;
    this.previousRight = 0;
    this.peekAt = 0;
    this.level = null;
  }
  push(samples) {
    // Frames without DSP output are valid. An empty chunk must never become
    // an undefined sample and poison the output circuit's persistent state.
    if (!samples.length) return;
    this.chunks.push(samples);
    this.queued += samples.length >> 1;
    const before = this.dropped;
    while (this.queued > this.limit && this.chunks.length > 1) {
      const n = (this.chunks.shift().length - this.offset) >> 1;
      this.queued -= n;
      this.dropped += n;
      this.offset = 0;
    }
    // A no-NMI music wait can deliver seconds in a single block. Keeping that
    // whole block defeats the latency limit and plays old scene effects late.
    if (this.queued > this.limit) {
      const n = this.queued - this.limit;
      this.offset += n * 2;
      this.queued -= n;
      this.dropped += n;
    }
    if (this.dropped !== before && this.running) this.broken = true;
  }
  // Rate control while the frame clock follows the display (frame-pacing.mjs):
  // the playback rate follows the smoothed fill level against the prebuffer,
  // rate = 1 + RATE_GAIN * (level - prebuffer) / prebuffer within +-RATE_LIMIT.
  // A display 0.1 % fast settles 20 % above the prebuffer; the loop's time
  // constant is about prebuffer / (sampleRate * RATE_GAIN), 8 s at 40 ms.
  control(frames, sampleRate) {
    if (!this.running) {
      this.level = null;
      this.rate = 1;
      return;
    }
    const weight = Math.min(1, frames / (LEVEL_SMOOTHING_S * sampleRate));
    this.level =
      this.level === null ? this.queued : this.level + (this.queued - this.level) * weight;
    const error = (this.level - this.prebuffer) / this.prebuffer;
    this.rate = 1 + Math.max(-RATE_LIMIT, Math.min(RATE_LIMIT, RATE_GAIN * error));
  }
  // Consume the current pair; it becomes the interpolation's previous pair.
  take() {
    const c = this.chunks[0];
    this.previousLeft = c[this.offset] / INT16_SCALE;
    this.previousRight = c[this.offset + 1] / INT16_SCALE;
    this.offset += 2;
    this.queued--;
    this.played++;
    if (this.offset >= c.length) {
      this.chunks.shift();
      this.offset = 0;
    }
  }
  // Chunk index and offset of the pair ahead pairs after the current one, or
  // the last queued pair when fewer are queued.
  peek(ahead) {
    let index = 0,
      at = this.offset + 2 * ahead;
    while (index < this.chunks.length - 1 && at >= this.chunks[index].length) {
      at -= this.chunks[index].length;
      index++;
    }
    const c = this.chunks[index];
    this.peekAt = Math.min(at, c.length - 2);
    return c;
  }
  fill(left, right) {
    if (!this.running && this.queued >= this.prebuffer) {
      this.running = true;
      this.broken = true;
    }
    for (let i = 0; i < left.length; i++) {
      const c = this.chunks[0];
      let l = 0,
        r = 0;
      if (!this.running || !c) {
        if (this.running) {
          // Ran empty while playing: bridge the step and buffer more next time.
          this.underruns++;
          this.prebuffer = Math.min(this.prebuffer * 2, this.maxPrebuffer);
          this.broken = true;
        }
        this.silent++;
        this.running = false;
        this.phase = 0;
      } else if (this.phase === 0 && this.rate === 1) {
        // Unchanged rate: each queued pair exactly once.
        l = c[this.offset] / INT16_SCALE;
        r = c[this.offset + 1] / INT16_SCALE;
        this.take();
      } else {
        // Catmull-Rom between the current pair and the next one at phase.
        const t = this.phase,
          l1 = c[this.offset] / INT16_SCALE,
          r1 = c[this.offset + 1] / INT16_SCALE;
        const n2 = this.peek(1),
          l2 = n2[this.peekAt] / INT16_SCALE,
          r2 = n2[this.peekAt + 1] / INT16_SCALE;
        const n3 = this.peek(2),
          l3 = n3[this.peekAt] / INT16_SCALE,
          r3 = n3[this.peekAt + 1] / INT16_SCALE;
        l = catmullRom(this.previousLeft, l1, l2, l3, t);
        r = catmullRom(this.previousRight, r1, r2, r3, t);
        this.phase += this.rate;
        while (this.phase >= 1 && this.chunks.length) {
          this.take();
          this.phase -= 1;
        }
      }
      if (this.declick) {
        if (this.broken) {
          this.offsetLeft = this.lastLeft - l;
          this.offsetRight = this.lastRight - r;
          this.broken = false;
        }
        l += this.offsetLeft;
        r += this.offsetRight;
        this.offsetLeft *= DECLICK_DECAY;
        this.offsetRight *= DECLICK_DECAY;
        this.lastLeft = l;
        this.lastRight = r;
      } else this.broken = false;
      left[i] = l;
      right[i] = r;
    }
  }
}
