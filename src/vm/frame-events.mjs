// Lag-free frame events (user decision 2026-10-20, docs/STRATEGY.md, "Live model").
// Without a CPU timing model, an NMI arises only where the original cannot
// proceed without it: in an original polling loop whose condition holds right now.
// Working code runs through without an NMI (no lag frame, see docs/STRATEGY.md,
// slowdowns). The register side of the device model (the reads it answers, the writes
// it passes on) is src/platform/devices.mjs.
import { taskStop } from '../system/task-stop.mjs';
import { VmFault } from './memory.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { DSP_RATE_HZ, NTSC, PAL } from '../constants/video-standard.mjs';
import { FRAME_INTERRUPT } from '../state/frame-control.mjs';

// The named waits: the original's polling loops that only an NMI can end, by kind.
// frame: the frame counter; text: a text upload of the game NMI (instant text can
// service it at once); upload: another NMI job; sound: the sound driver's music beat,
// where with the NMI disabled (title after loading) only audio time passes, one sample
// (32 kHz) per pass. The original branches behind each name and their ROM conditions
// are checked in tools/original-wait-branches.mjs.
export const WAITS = Object.freeze({
  counterWord: 'frame',
  counterByte: 'frame',
  textMap: 'text',
  textTileClear: 'text',
  textBuffer: 'text',
  textReadback: 'text',
  cutsceneFade: 'upload',
  portraitRequest: 'upload',
  jobLists: 'upload',
  musicBeat: 'sound',
  musicCue: 'sound',
});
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
  // One pass of the named wait whose loop condition holds: true when the NMI arrives.
  nmiAt(wait) {
    const kind = WAITS[wait];
    if (kind === undefined) taskStop('frame_wait_unknown', { wait });
    if (this.inNmi) taskStop('frame_nested_nmi', { wait });
    // Without NMI enabled, the original halts at this loop forever.
    if (this.interruptMask === undefined) taskStop('frame_interrupt_mask_required', { wait });
    if (!(this.interruptMask & FRAME_INTERRUPT)) {
      if (this.sound && kind === 'sound') {
        this.#audioOnly(1);
        return false;
      }
      taskStop('frame_nmi_disabled', { wait });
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
