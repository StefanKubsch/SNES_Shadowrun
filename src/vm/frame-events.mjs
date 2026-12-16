// Lag-free frame events (user decision 2026-10-20, docs/STRATEGY.md, "Live model").
// Without a CPU timing model, an NMI arises only where the original cannot
// proceed without it: at the back branch of an original wait loop whose
// condition would branch back again right now. Working code runs through
// without an NMI (no lag frame, see docs/STRATEGY.md, slowdowns). The point is
// canonical: the back branch still uses the flags of the previous read, and the
// next read sees the value after RTI. Other points of the same loop differ
// only in the hardware frame below S. The register side of the device model (the
// reads it answers, the writes it passes on) is src/platform/devices.mjs.
import { taskStop } from '../system/task-stop.mjs';
import { VmFault } from './memory.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { FLAG_NEGATIVE, FLAG_ZERO } from '../constants/cpu-flags.mjs';
import { DSP_RATE_HZ, NTSC, PAL } from '../constants/video-standard.mjs';
import { FRAME_INTERRUPT } from '../state/frame-control.mjs';
const Z = FLAG_ZERO,
  N = FLAG_NEGATIVE;
const taken = (flag, set) => (status) => !!(status & flag) === set;
// Back branch -> condition under which it branches back (bytes from the ROM).
export const BLOCKING_BRANCHES = new Map([
  [0x81b0a9, taken(Z, true)], // B0A1: CMP 7E1C76 / BEQ B0A5
  [0x81eed1, taken(Z, true)], // EEBB: CMP 7E1C76 / BEQ EECD (BYTE counter path)
  [0x81acb2, taken(Z, false)], // ACAF: LDA 01F8 / BNE
  [0x81acc0, taken(Z, false)], // ACBD: LDA 01F6 / BNE
  [0x81acc6, taken(Z, false)], // ACC3: LDA 01FA / BNE
  [0x81accc, taken(Z, false)], // ACC9: LDA 01FC / BNE
  [0x81cf4f, taken(Z, false)], // CDF8 fade poll: LDA 11A3 / BNE CF4C
  [0x80901f, taken(N, false)], // LDA 0140 / BPL 901C
  [0x80ae0f, taken(Z, false)], // LDA 1562 / BNE AE0C
  [0x80ae61, taken(Z, false)], // LDA 1562 / BNE AE5E
  // Music beat of the sound driver on port 2 (frontend): the APU runs only per NMI.
  [0x81e1bb, taken(Z, false)], // LDA 2142 / CMP #2 / BNE E1B6
  [0x81e515, taken(Z, false)], // LDA 2142 / CMP #3 / BNE E510
  [0x81d6bd, taken(Z, false)], // LDA 2142 / BNE D6BA (title)
  [0x81d785, taken(Z, false)], // LDA 2142 / BNE D782
  [0x81d7a1, taken(Z, false)], // LDA 2142 / BNE D79E
  [0x81d7ba, taken(Z, false)], // LDA 2142 / BNE D7B7
  [0x81d7fa, taken(Z, false)], // LDA 2142 / BNE D7F7
]);
// Of these, the waits for the sound driver: with NMI disabled (title after
// loading) only audio time passes there, one sample (32 kHz) per back branch. The
// original polls without an interrupt until the driver answers; the CPU work
// itself stays timeless as in the rest of the model.
const APU_WAITS = new Set([0x81e1bb, 0x81e515, 0x81d6bd, 0x81d785, 0x81d7a1, 0x81d7ba, 0x81d7fa]);
// The lag-free frame source of an event set, or null for recorded interrupt records.
export const lagFree = (events) =>
  events?.interrupts instanceof LagFreeFrames ? events.interrupts : null;

export class LagFreeFrames {
  // onNmi runs at NMI entry before the handler: end of the visible frame.
  // pad(k) returns the word for live NMI k (from zero), read at 9E13.
  // sound (src/audio/sequencer.mjs) receives one frame of audio time per NMI.
  // onIdle runs after each picture period of audio time without an NMI (NMI disabled).
  // interruptMask: the register's (src/state/frame-control.mjs), undefined until written.
  constructor({ pad = () => 0, interruptMask, onNmi = null, onIdle = null, sound = null } = {}) {
    if (
      typeof pad !== 'function' ||
      (onNmi !== null && typeof onNmi !== 'function') ||
      (onIdle !== null && typeof onIdle !== 'function')
    )
      throw new VmFault('frame_pad_source_required');
    if (
      interruptMask !== undefined &&
      !(Number.isInteger(interruptMask) && interruptMask >= 0 && interruptMask <= BYTE_MASK)
    )
      throw new VmFault('frame_interrupt_mask_required');
    this.pad = pad;
    this.interruptMask = interruptMask;
    this.onNmi = onNmi;
    this.onIdle = onIdle;
    this.sound = sound;
    this.inNmi = false;
    this.latched = undefined;
    this.nmis = 0;
    this.audioSamples = 0;
    // Audio time since the last NMI or idle picture.
    this.idleSamples = 0;
    // STAT78 bit 4: a PAL console, unless the 50/60 Hz switch selects 60 Hz.
    this.pal = true;
  }
  // Before the wait instruction at pc with the flags of the preceding read.
  nmiAt(status, pc) {
    const loops = BLOCKING_BRANCHES.get(pc);
    if (loops === undefined || !loops(status)) return false;
    if (this.inNmi) taskStop('frame_nested_nmi', { pc });
    // Without NMI enabled, the original halts at this loop forever.
    if (this.interruptMask === undefined) taskStop('frame_interrupt_mask_required', { pc });
    if (!(this.interruptMask & FRAME_INTERRUPT)) {
      if (this.sound && APU_WAITS.has(pc)) {
        this.#audioOnly(1);
        return false;
      }
      taskStop('frame_nmi_disabled', { pc });
    }
    return true;
  }
  // A loading pass of the original with the NMI disabled, run here at once: the sound
  // processor plays on for its master clocks.
  elapse(masterClocks) {
    if (this.interruptMask === undefined || this.interruptMask & FRAME_INTERRUPT)
      taskStop('frame_elapse_nmi_enabled', { masterClocks });
    const standard = this.pal ? PAL : NTSC;
    if (this.sound) this.#audioOnly(Math.round((masterClocks * DSP_RATE_HZ) / standard.masterHz));
  }
  // Audio time with the NMI disabled, by picture periods: each full one is an idle picture.
  #audioOnly(samples) {
    for (const period = (this.pal ? PAL : NTSC).samplesPerPicture; samples > 0;) {
      const step = Math.min(samples, Math.ceil(period - this.idleSamples));
      this.sound.advance(step);
      this.audioSamples += step;
      samples -= step;
      if ((this.idleSamples += step) < period) continue;
      this.idleSamples -= period;
      this.onIdle?.();
    }
  }
  enterNmi() {
    this.idleSamples = 0;
    this.onNmi?.(this.nmis);
    this.sound?.frame();
    this.inNmi = true;
    this.latched = undefined;
    this.nmis++;
  }
  leaveNmi() {
    this.inNmi = false;
    this.latched = undefined;
  }
}
