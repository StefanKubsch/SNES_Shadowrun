// Output protection after the master volume (docs/AUDIO-OUTPUT.md, "Volume
// controls"): a stereo-linked look-ahead peak limiter at -1 dBFS. Raised music and
// effects can exceed full scale on rare peaks; the limiter lowers only those, and
// below its ceiling its output is the input delayed by the look-ahead, bit for bit.
//
// Gain: each pair needs ceiling / peak when its larger channel exceeds the ceiling.
// The minimum of that over the last N pairs, released exponentially, is averaged
// over N pairs and applied to the input delayed by N - 1 pairs. A peak therefore
// lies in every averaged window position, so its output never exceeds the ceiling,
// and the gain moves smoothly in and out instead of clipping the waveform.
const CEILING = 0.891251, // -1 dBFS
  LOOKAHEAD_SECONDS = 0.002,
  RELEASE_SECONDS = 0.08,
  // A released gain this close to 1 (0.0001 dB) counts as 1, so pass-through becomes
  // exact again, about 0.9 s after the last reduction.
  UNITY_EPSILON = 1e-5;

export class PeakLimiter {
  constructor(sampleRate, { ceiling = CEILING } = {}) {
    this.ceiling = ceiling;
    this.length = Math.max(1, Math.round(LOOKAHEAD_SECONDS * sampleRate));
    this.release = 1 - Math.exp(-1 / (RELEASE_SECONDS * sampleRate));
    const n = this.length;
    // Pairs between input and output.
    this.delay = n - 1;
    // Required gains, released gains and delayed input, each a ring of N entries.
    this.required = new Float64Array(n).fill(1);
    this.released = new Float64Array(n).fill(1);
    this.delayLeft = new Float32Array(n);
    this.delayRight = new Float32Array(n);
    this.position = 0;
    this.gain = 1;
    this.sum = n;
    // Pairs since the last required gain below 1, and released entries below 1.
    this.sinceLimit = n;
    this.reduced = 0;
    this.limited = 0;
  }
  process(left, right) {
    const n = this.length,
      ceiling = this.ceiling;
    for (let i = 0; i < left.length; i++) {
      const p = this.position,
        l = left[i],
        r = right[i],
        peak = Math.max(Math.abs(l), Math.abs(r));
      // The output is the oldest delayed pair; with N = 1 it is the current one.
      const delayed = n === 1 ? p : (p + 1) % n;
      this.required[p] = peak > ceiling ? ceiling / peak : 1;
      if (this.required[p] < 1) this.sinceLimit = 0;
      else if (this.sinceLimit < n) this.sinceLimit++;
      let hold = 1;
      if (this.sinceLimit < n) for (let k = 0; k < n; k++) hold = Math.min(hold, this.required[k]);
      let gain = Math.min(hold, this.gain + (1 - this.gain) * this.release);
      if (1 - gain < UNITY_EPSILON) gain = 1;
      this.gain = gain;
      const old = this.released[p];
      if (old < 1) this.reduced--;
      if (gain < 1) this.reduced++;
      this.released[p] = gain;
      this.sum += gain - old;
      if (this.reduced === 0) this.sum = n;
      const applied = this.reduced === 0 ? 1 : this.sum / n;
      this.delayLeft[p] = l;
      this.delayRight[p] = r;
      if (applied < 1) this.limited++;
      left[i] = applied === 1 ? this.delayLeft[delayed] : this.delayLeft[delayed] * applied;
      right[i] = applied === 1 ? this.delayRight[delayed] : this.delayRight[delayed] * applied;
      this.position = (p + 1) % n;
    }
  }
}
