// The DSP register port of the SNES audio player: the native driver writes and reads
// the 128 DSP registers (Book I table 3-7-1, PDF 168) through the sound processor I/O
// ($F2/$F3, tools/spc-io.mjs); this port turns them into the named
// settings of the mixer (src/audio/mixer.mjs) and shows the values the mixer reports
// (envelope and output levels, ended voices). It also gives the mixer its instruments:
// the directory at DIR * 100H names per instrument the start and loop address of a BRR
// sample in the sound processor memory (table 3-7-5, PDF 178), and the sample record is
// that memory from the address up to the block with the end bit (PDF 179).
import { VmFault } from '../src/vm/memory.mjs';
import { Mixer } from '../src/audio/mixer.mjs';
import {
  VOL_L,
  VOL_R,
  PITCH_L,
  PITCH_H,
  SRCN,
  ADSR1,
  ADSR2,
  GAIN,
  ENVX,
  OUTX,
  MVOL_L,
  MVOL_R,
  EVOL_L,
  EVOL_R,
  KON,
  KOF,
  FLG,
  ENDX,
  EFB,
  PMON,
  NON,
  EON,
  DIR,
  ESA,
  EDL,
  FIR_COEFFICIENT,
  FLG_RESET,
  FLG_MUTE,
  FLG_ECHO_OFF,
  FLG_NOISE_CLOCK,
  DSP_REGISTER_COUNT,
  REGISTER_ROW_SHIFT,
  REGISTER_COLUMN_MASK,
  PITCH_H_MASK,
  EDL_MASK,
  DIRECTORY_ENTRY_SHIFT,
  DIRECTORY_LOOP_OFFSET,
  BRR_BLOCK_BYTES,
  BRR_END,
} from '../src/platform/audio/dsp-registers.mjs';
import { ARAM_SIZE } from './spc-io.mjs';
import { BYTE_BITS, WORD_MASK } from '../src/constants/bits.mjs';

const INT8_SHIFT = 24;
const s8 = (x) => (x << INT8_SHIFT) >> INT8_SHIFT;
// The global registers by address; the voice registers by column below.
const GLOBAL = {
  [MVOL_L]: (m, v) => (m.mainVolume[0] = s8(v)),
  [MVOL_R]: (m, v) => (m.mainVolume[1] = s8(v)),
  [EVOL_L]: (m, v) => (m.echoVolume[0] = s8(v)),
  [EVOL_R]: (m, v) => (m.echoVolume[1] = s8(v)),
  [KON]: (m, v) => m.keyOn(v),
  [KOF]: (m, v) => (m.keyOff = v),
  [FLG]: (m, v) => {
    m.reset = !!(v & FLG_RESET);
    m.mute = !!(v & FLG_MUTE);
    m.echoWritesOff = !!(v & FLG_ECHO_OFF);
    m.noiseRate = v & FLG_NOISE_CLOCK;
  },
  [ENDX]: (m) => m.clearEnded(),
  [EFB]: (m, v) => (m.echoFeedback = s8(v)),
  [PMON]: (m, v) => (m.modulatedVoices = v),
  [NON]: (m, v) => (m.noiseVoices = v),
  [EON]: (m, v) => (m.echoVoices = v),
  [DIR]: (m, v) => (m.instrumentTable = v),
  [ESA]: (m, v) => (m.echoStart = v),
  [EDL]: (m, v) => (m.echoDelay = v & EDL_MASK),
};
const VOICE = {
  [VOL_L]: (voice, v) => (voice.volume[0] = s8(v)),
  [VOL_R]: (voice, v) => (voice.volume[1] = s8(v)),
  [PITCH_L]: (voice, v, regs) =>
    (voice.pitch =
      ((regs[(voice.n << REGISTER_ROW_SHIFT) | PITCH_H] & PITCH_H_MASK) << BYTE_BITS) | v),
  [PITCH_H]: (voice, v, regs) =>
    (voice.pitch =
      ((v & PITCH_H_MASK) << BYTE_BITS) | regs[(voice.n << REGISTER_ROW_SHIFT) | PITCH_L]),
  [SRCN]: (voice, v) => (voice.instrument = v),
  [ADSR1]: (voice, v) => (voice.adsr1 = v),
  [ADSR2]: (voice, v) => (voice.adsr2 = v),
  [GAIN]: (voice, v) => (voice.gain = v),
};

export class DspPort {
  constructor(ram) {
    if (!(ram instanceof Uint8Array) || ram.length !== ARAM_SIZE)
      throw new VmFault('dsp_aram_required');
    this.ram = ram;
    this.mixer = new Mixer((table, n, start) => this.instrument(table, n, start));
    this.registers = new Uint8Array(DSP_REGISTER_COUNT);
    // Reset, mute and echo writes off after power-on (PDF 175).
    this.registers[FLG] = FLG_RESET | FLG_MUTE | FLG_ECHO_OFF;
  }
  // The sample record at the start or loop address of instrument n of the directory
  // at page table.
  instrument(table, n, start) {
    const ram = this.ram,
      entry =
        ((table << BYTE_BITS) +
          (n << DIRECTORY_ENTRY_SHIFT) +
          (start ? 0 : DIRECTORY_LOOP_OFFSET)) &
        WORD_MASK,
      at = ram[entry] | (ram[(entry + 1) & WORD_MASK] << BYTE_BITS);
    let end = at;
    while (end + BRR_BLOCK_BYTES <= ARAM_SIZE && !(ram[end] & BRR_END)) end += BRR_BLOCK_BYTES;
    return { bytes: ram.subarray(at, Math.min(end + BRR_BLOCK_BYTES, ARAM_SIZE)), offset: 0 };
  }
  read(address) {
    const mixer = this.mixer,
      column = address & REGISTER_COLUMN_MASK;
    if (column === ENVX) return mixer.voices[address >> REGISTER_ROW_SHIFT].envelopeLevel;
    if (column === OUTX) return mixer.voices[address >> REGISTER_ROW_SHIFT].outputLevel;
    return address === ENDX ? mixer.endedVoices : this.registers[address];
  }
  write(address, value) {
    const mixer = this.mixer,
      row = address >> REGISTER_ROW_SHIFT,
      column = address & REGISTER_COLUMN_MASK;
    this.registers[address] = value;
    if (column === ENVX) {
      mixer.voices[row].envelopeLevel = value;
      mixer.envelopeBuffer = value;
    } else if (column === OUTX) {
      mixer.voices[row].outputLevel = value;
      mixer.outputBuffer = value;
    } else if (column === FIR_COEFFICIENT) mixer.fir[row] = s8(value);
    else if (VOICE[column]) VOICE[column](mixer.voices[row], value, this.registers);
    else GLOBAL[address]?.(mixer, value);
  }
  // The register file with the values the mixer reports.
  get regs() {
    const r = this.registers,
      mixer = this.mixer;
    for (const voice of mixer.voices) {
      r[(voice.n << REGISTER_ROW_SHIFT) | ENVX] = voice.envelopeLevel;
      r[(voice.n << REGISTER_ROW_SHIFT) | OUTX] = voice.outputLevel;
    }
    r[ENDX] = mixer.endedVoices;
    return r;
  }
  sample() {
    this.mixer.sample();
  }
  get latches() {
    return this.mixer.latches;
  }
  get echoLength() {
    return this.mixer.bus.length;
  }
  get echoOffset() {
    return this.mixer.bus.offset;
  }
  get voices() {
    return this.mixer.voices;
  }
  get effects() {
    return this.mixer.effects;
  }
  get out() {
    return this.mixer.bus.out;
  }
  set out(buffer) {
    this.mixer.bus.out = buffer;
  }
  get outCount() {
    return this.mixer.bus.outCount;
  }
  set outCount(count) {
    this.mixer.bus.outCount = count;
  }
}
