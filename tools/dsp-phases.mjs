// Phase-by-phase DSP stepping for cycle-exact comparisons (tools only, block 425). The
// reference model runs whole Ts through Dsp.sample() (tools/reference-dsp.mjs); the Mesen comparison
// in tools/sound-apu.test.mjs advances the DSP to each observed cycle and therefore
// steps single phases through this table, which follows sample()'s order.
import { VOICE_COUNT } from '../src/platform/audio/dsp-registers.mjs';

export const PHASES_PER_SAMPLE = 32;
// Sequence of a Ts in 32 phases: per voice V1 (source number, directory address of the
// previous voice), V2 (directory entry, ADSR(1), pitch L), V3 (pitch H,
// BRR header and byte, PMON, key-on, interpolation, envelope), V4 (BRR decoding,
// progress, output left), V5 (right, ENDX buffer), V6 (OUTX buffer),
// V7 (ENDX, ENVX buffer), V8 (OUTX), V9 (ENVX); in addition the shared steps
// 27-30 (PMON, NON/EON/DIR, KON/KOF every second Ts, counter and noise) and the
// echo 22-30 (FIR, output, feedback, write to ARAM). Each entry names a step method
// (v1-v9, v3a-v3c for the split V3, m27-m30, e22-e30) and its voice.
// The phases follow sample(): voices 1-6 repeat one three-phase pattern (phases 2-19),
// in which V1 runs after V7. The chip runs V1 of voice 0 first in phase 17; the two
// steps share no state, so the order is equivalent.
export const PHASES = [
  ['v5', 0, 'v2', 1],
  ['v6', 0, 'v3', 1],
  ...Array.from({ length: VOICE_COUNT - 2 }, (_, k) => {
    const n = k + 1;
    return [
      ['v7', n - 1, 'v1', (n + 2) % VOICE_COUNT, 'v4', n],
      ['v8', n - 1, 'v5', n, 'v2', n + 1],
      ['v9', n - 1, 'v6', n, 'v3', n + 1],
    ];
  }).flat(),
  ['v1', 1, 'v7', 6, 'v4', 7],
  ['v8', 6, 'v5', 7, 'v2', 0],
  ['v3a', 0, 'v9', 6, 'v6', 7, 'e22', 0],
  ['v7', 7, 'e23', 0],
  ['v8', 7, 'e24', 0],
  ['v3b', 0, 'v9', 7, 'e25', 0],
  ['e26', 0],
  ['m27', 0, 'e27', 0],
  ['m28', 0, 'e28', 0],
  ['m29', 0, 'e29', 0],
  ['m30', 0, 'v3c', 0, 'e30', 0],
  ['v4', 0, 'v1', 2],
];

// A DSP class stepping single phases: phase (0-31) and clocks (phases run). A Ts from
// a phase other than 0 runs through the table.
export const phased = (Base) =>
  class extends Base {
    phase = 0;
    clocks = 0;
    sample() {
      if (this.phase) this.clock(PHASES_PER_SAMPLE);
      else {
        super.sample();
        this.clocks += PHASES_PER_SAMPLE;
      }
    }
    // Any number of phases from the current one, step by step through PHASES.
    clock(phases) {
      for (let k = 0; k < phases; k++) {
        const steps = PHASES[this.phase];
        for (let i = 0; i < steps.length; i += 2) {
          const name = steps[i],
            v = this.voices[steps[i + 1]];
          this[name](v);
          if (this.effects && name[0] === 'e') this.effects[name](v);
        }
        this.phase = (this.phase + 1) % PHASES_PER_SAMPLE;
        this.clocks++;
      }
    }
  };
