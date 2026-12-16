// The mixer of decision 7 (docs/READABLE-GAME.md, phase 7 part B, b-mixer): eight
// voices play BRR sample records with the original envelopes, Gaussian pitch
// interpolation, noise and pitch modulation, and an echo with its own memory, feedback
// and eight-tap FIR filter. It reproduces the SNES DSP sample for sample (Book I sound
// part, chapter 7, PDF 168 to 179; tools/reference-dsp.mjs is the register-level model
// it replaced, tools/mixer-reference.test.mjs compares both on the full schedule).
//
// Sources: 7.2.1.1/2 (PDF 169) volumes in two's complement, pitch 14 bits with 1000H
// the original pitch; 7.2.1.3/4 (PDF 170-172) ADSR and GAIN with the times of tables
// 3-7-2 and 3-7-3; 7.2.1.5/6 (PDF 173) envelope and output per Ts (32 kHz); 7.2.2.1
// (PDF 174) key on and off, release by 1/256 per Ts; 7.2.2.2/3 (PDF 174) pitch
// modulation P' = P(1 + y0) by the previous voice, noise instead of the sample;
// 7.2.2.4-11 (PDF 175-177) echo voices, reset, mute, echo writes, noise clock, main and
// echo volumes, echo start and delay (2 KByte per 16 ms, 4 bytes at 0), feedback and
// FIR; 7.3 (PDF 178/179) BRR blocks of 9 bytes, header range, filter, loop and end.
// The calculation steps inside a Ts (phases, rounding, clamping, the shared rate
// counter, the Gaussian table, the key-on delay, key latches every second Ts) are the
// known chip behaviour that the reference model checked against Mesen.
//
// Instruments: source(table, instrument, start) gives the sample record of an
// instrument number as { bytes, offset }: its BRR bytes and the byte offset of its
// start (start true) or loop. A voice reads only its record; bytes past its end read
// as zero. The echo memory belongs to the mixer and starts silent (user decision
// 2026-12-16); the echo start page and delay address it as on the chip.

const VOICE_COUNT = 8,
  CHANNELS = 2,
  FIR_TAPS = 8,
  FIR_TAP_MASK = FIR_TAPS - 1,
  // Voice 0 has no previous voice to modulate it (PDF 174).
  MODULATED_VOICES = 0xfe;
// Rate counter: period and phase offset per rate (tables 3-7-2 to 3-7-4).
const RATES = [
  0, 2048, 1536, 1280, 1024, 768, 640, 512, 384, 320, 256, 192, 160, 128, 96, 80, 64, 48, 40, 32,
  24, 20, 16, 12, 10, 8, 6, 5, 4, 3, 2, 1,
];
const OFFSETS = [
  1, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040,
  536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 0, 0,
];
const COUNTER_RANGE = 2048 * 5 * 3;
const ATTACK = 0,
  DECAY = 1,
  SUSTAIN = 2,
  RELEASE = 3;
// Envelope: 11 bits, 0x800 = 1.0; the envelope level shows its upper seven bits.
const ENVELOPE_MAX = 0x7ff,
  ENVELOPE_LEVEL_SHIFT = 4,
  ENVELOPE_STEP = 0x20,
  ENVELOPE_FINE_STEP = 0x08,
  ENVELOPE_FAST_ATTACK_STEP = 0x400,
  BENT_LINE_KNEE = 0x600,
  EXPONENTIAL_SHIFT = 8,
  RELEASE_STEP = 8,
  DIRECT_GAIN_SCALE = 0x10,
  SUSTAIN_LEVEL_SHIFT = 8,
  RATE_EVERY_SAMPLE = 31,
  DECAY_RATE_BASE = 0x10,
  DECAY_RATE_X2 = 0x0e,
  DECAY_RATE_X2_SHIFT = 3;
// ADSR(1): D7 ADSR on, D6-D4 decay, D3-D0 attack; ADSR(2): D7-D5 sustain level,
// D4-D0 sustain rate; GAIN: D7 = 0 direct, else mode D6/D5 and rate D4-D0.
const ADSR_ENABLE = 0x80,
  ATTACK_RATE = 0x0f,
  SUSTAIN_LEVEL_FIELD_SHIFT = 5,
  SUSTAIN_RATE = 0x1f,
  GAIN_MODE_SHIFT = 5,
  GAIN_RATE = 0x1f,
  GAIN_LINEAR_DECREASE = 4,
  GAIN_EXPONENTIAL_DECREASE = 5,
  GAIN_LINEAR_INCREASE = 6;
const KEY_ON_DELAY = 5,
  KEY_ON_STEPS = 3;
// Interpolation position: 12 fraction bits per sample; a BRR step decodes a group of
// four samples into a ring of three groups; bits 4-11 select the Gaussian taps.
const INTERP_SAMPLE_SHIFT = 12,
  INTERP_GAUSS_SHIFT = 4,
  INTERP_GROUP = 0x4000,
  INTERP_FRACTION_MASK = 0x3fff,
  INTERP_MAX = 0x7fff,
  GROUP_SAMPLES = 4,
  RING_SAMPLES = 12,
  NIBBLE_BITS = 4,
  BYTE_BITS = 8,
  BYTE_MASK = 0xff;
// BRR block: header (range D7-D4, filter D3/D2, loop D1, end D0) and eight data bytes.
const BRR_BLOCK = 9,
  BRR_END = 0x01,
  BRR_LOOP = 0x02,
  BRR_FILTER_MASK = 0x0c,
  BRR_FILTER_2 = 0x08,
  BRR_RANGE_SHIFT = 4,
  BRR_RANGE_INVALID = 0xd,
  BRR_SIGN_ONLY_SHIFT = 25,
  BRR_SIGN_ONLY_SCALE = 11;
const GAUSS_HALF = 256,
  GAUSS_SHIFT = 11;
// Signed 1.7 volumes and feedback, signed 2.6 FIR coefficients, the 11-bit envelope.
const VOLUME_SHIFT = 7,
  FIR_SHIFT = 6,
  ENVELOPE_SHIFT = 11,
  MODULATION_OUTPUT_SHIFT = 5,
  MODULATION_SCALE_SHIFT = 10;
// Noise: 15-bit shift register, new top bit = bit 0 XOR bit 1.
const NOISE_TOP_BIT = 0x4000,
  NOISE_TAP0_SHIFT = 14,
  NOISE_TAP1_SHIFT = 13;
// Echo memory: one stereo frame of two 16-bit samples per Ts, addressed by page.
const ECHO_MEMORY_BYTES = 0x10000,
  ECHO_ADDRESS_MASK = 0xffff,
  ECHO_FRAME_BYTES = 4,
  ECHO_DELAY_BYTES_SHIFT = 11;
// Gaussian interpolation: half curve of the chip (512 values, four taps sum to about
// 2048).
// prettier-ignore
export const GAUSS = Int16Array.of(
     0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,
     1,   1,   1,   1,   1,   1,   1,   1,   1,   1,   1,   2,   2,   2,   2,   2,
     2,   2,   3,   3,   3,   3,   3,   4,   4,   4,   4,   4,   5,   5,   5,   5,
     6,   6,   6,   6,   7,   7,   7,   8,   8,   8,   9,   9,   9,  10,  10,  10,
    11,  11,  11,  12,  12,  13,  13,  14,  14,  15,  15,  15,  16,  16,  17,  17,
    18,  19,  19,  20,  20,  21,  21,  22,  23,  23,  24,  24,  25,  26,  27,  27,
    28,  29,  29,  30,  31,  32,  32,  33,  34,  35,  36,  36,  37,  38,  39,  40,
    41,  42,  43,  44,  45,  46,  47,  48,  49,  50,  51,  52,  53,  54,  55,  56,
    58,  59,  60,  61,  62,  64,  65,  66,  67,  69,  70,  71,  73,  74,  76,  77,
    78,  80,  81,  83,  84,  86,  87,  89,  90,  92,  94,  95,  97,  99, 100, 102,
   104, 106, 107, 109, 111, 113, 115, 117, 118, 120, 122, 124, 126, 128, 130, 132,
   134, 137, 139, 141, 143, 145, 147, 150, 152, 154, 156, 159, 161, 163, 166, 168,
   171, 173, 175, 178, 180, 183, 186, 188, 191, 193, 196, 199, 201, 204, 207, 210,
   212, 215, 218, 221, 224, 227, 230, 233, 236, 239, 242, 245, 248, 251, 254, 257,
   260, 263, 267, 270, 273, 276, 280, 283, 286, 290, 293, 297, 300, 304, 307, 311,
   314, 318, 321, 325, 328, 332, 336, 339, 343, 347, 351, 354, 358, 362, 366, 370,
   374, 378, 381, 385, 389, 393, 397, 401, 405, 410, 414, 418, 422, 426, 430, 434,
   439, 443, 447, 451, 456, 460, 464, 469, 473, 477, 482, 486, 491, 495, 499, 504,
   508, 513, 517, 522, 527, 531, 536, 540, 545, 550, 554, 559, 563, 568, 573, 577,
   582, 587, 592, 596, 601, 606, 611, 615, 620, 625, 630, 635, 640, 644, 649, 654,
   659, 664, 669, 674, 678, 683, 688, 693, 698, 703, 708, 713, 718, 723, 728, 732,
   737, 742, 747, 752, 757, 762, 767, 772, 777, 782, 787, 792, 797, 802, 806, 811,
   816, 821, 826, 831, 836, 841, 846, 851, 855, 860, 865, 870, 875, 880, 884, 889,
   894, 899, 904, 908, 913, 918, 923, 927, 932, 937, 941, 946, 951, 955, 960, 965,
   969, 974, 978, 983, 988, 992, 997,1001,1005,1010,1014,1019,1023,1027,1032,1036,
  1040,1045,1049,1053,1057,1061,1066,1070,1074,1078,1082,1086,1090,1094,1098,1102,
  1106,1109,1113,1117,1121,1125,1128,1132,1136,1139,1143,1146,1150,1153,1157,1160,
  1164,1167,1170,1174,1177,1180,1183,1186,1190,1193,1196,1199,1202,1205,1207,1210,
  1213,1216,1219,1221,1224,1227,1229,1232,1234,1237,1239,1241,1244,1246,1248,1251,
  1253,1255,1257,1259,1261,1263,1265,1267,1269,1270,1272,1274,1275,1277,1279,1280,
  1282,1283,1284,1286,1287,1288,1290,1291,1292,1293,1294,1295,1296,1297,1297,1298,
  1299,1300,1300,1301,1302,1302,1303,1303,1303,1304,1304,1304,1304,1304,1305,1305,
);
const INT16_SHIFT = 16,
  INT32_SIGN_SHIFT = 31,
  INT16_MAX = 0x7fff;
const s16 = (x) => (x << INT16_SHIFT) >> INT16_SHIFT;
const clamp16 = (x) => (s16(x) === x ? x : (x >> INT32_SIGN_SHIFT) ^ INT16_MAX);
const EMPTY = new Uint8Array(0);

// A voice: its settings (volumes, pitch, instrument, ADSR, GAIN) and its playing state.
class Voice {
  constructor(n) {
    this.n = n;
    this.bit = 1 << n;
    this.volume = new Int32Array(CHANNELS);
    this.pitch = 0;
    this.instrument = 0;
    this.adsr1 = 0;
    this.adsr2 = 0;
    this.gain = 0;
    // What the voice shows: envelope level (upper seven bits) and output (high byte).
    this.envelopeLevel = 0;
    this.outputLevel = 0;
    this.mode = RELEASE;
    this.env = 0;
    this.hidden = 0;
    this.konDelay = 0;
    this.envelopeShown = 0;
    // The sample record and the BRR block and byte the voice reads.
    this.sample = EMPTY;
    this.block = 0;
    this.byte = 1;
    this.interpPos = 0;
    this.buf = new Int32Array(RING_SAMPLES);
    this.bufPos = 0;
  }
}

// The echo state of one output: its memory, FIR history, position and the sums of a Ts.
// The main output has one; the optional effects bus a second over the same settings.
class EchoBus {
  constructor() {
    this.memory = new Uint8Array(ECHO_MEMORY_BYTES);
    this.history = new Int32Array(FIR_TAPS * CHANNELS);
    this.historyPos = 0;
    this.offset = 0;
    this.length = 0;
    this.start = 0;
    this.pointer = 0;
    this.writesOff = true;
    this.mainOut = new Int32Array(CHANNELS);
    this.echoOut = new Int32Array(CHANNELS);
    this.echoIn = new Int32Array(CHANNELS);
    // Output: Int16Array of L/R pairs up to its length; null = no output.
    this.out = null;
    this.outCount = 0;
  }
}

export class Mixer {
  constructor(source = () => ({ bytes: EMPTY, offset: 0 })) {
    this.source = source;
    this.voices = Array.from({ length: VOICE_COUNT }, (_, n) => new Voice(n));
    // Shared settings.
    this.mainVolume = new Int32Array(CHANNELS);
    this.echoVolume = new Int32Array(CHANNELS);
    this.echoFeedback = 0;
    this.fir = new Int32Array(FIR_TAPS);
    this.modulatedVoices = 0;
    this.noiseVoices = 0;
    this.echoVoices = 0;
    this.instrumentTable = 0;
    this.echoStart = 0;
    this.echoDelay = 0;
    this.keyOff = 0;
    // Power-on: reset, mute and echo writes off.
    this.reset = true;
    this.mute = true;
    this.echoWritesOff = true;
    this.noiseRate = 0;
    this.endedVoices = 0;
    // Key-on requests and the latches.
    this.newKon = 0;
    this.kon = 0;
    this.koff = 0;
    this.everyOther = 1;
    this.latches = 0;
    this.counter = 0;
    this.noise = NOISE_TOP_BIT;
    // Values the phases pass on, shared by the voices as in the chip.
    this.tableLatch = 0;
    this.instrumentLatch = 0;
    this.entryTable = 0;
    this.entryInstrument = 0;
    this.nextTable = 0;
    this.nextInstrument = 0;
    this.nextStart = false;
    this.adsr1 = 0;
    this.pitch = 0;
    this.header = 0;
    this.brrByte = 0;
    this.looped = 0;
    this.output = 0;
    this.pmon = 0;
    this.non = 0;
    this.eon = 0;
    this.endedBuffer = 0;
    this.outputBuffer = 0;
    this.envelopeBuffer = 0;
    this.bus = new EchoBus();
    // The effects bus mixes the voices outside musicVoices (src/browser/mix-buses.mjs).
    this.effects = null;
    this.musicVoices = 0;
  }
  enableEffects(length) {
    this.effects = new EchoBus();
    this.effects.out = new Int16Array(length);
  }
  keyOn(voices) {
    this.newKon = voices;
  }
  clearEnded() {
    this.endedVoices = 0;
    this.endedBuffer = 0;
  }
  counterFires(rate) {
    return rate !== 0 && (this.counter + OFFSETS[rate]) % RATES[rate] === 0;
  }
  // One Ts in the chip's 32 phases (tools/reference-dsp.mjs names them): per voice
  // V1 instrument, V2 next sample position, ADSR(1) and pitch, V3 BRR header and byte,
  // modulation, key-on, interpolation and envelope (V3A-V3C apart for voice 0), V4 BRR
  // decoding and output left, V5 right and the ended voices, V6-V9 the shown values;
  // the shared steps 27-30 and the echo steps 22-30, each repeated for the effects bus.
  sample() {
    const voices = this.voices,
      bus = this.bus,
      effects = this.effects;
    this.v5(voices[0]);
    this.v2(voices[1]);
    this.v6();
    this.v3(voices[1]);
    for (let n = 1; n < VOICE_COUNT - 1; n++) {
      const before = voices[n - 1],
        v = voices[n],
        after = voices[n + 1];
      this.v7(before);
      this.v1(voices[(n + 2) % VOICE_COUNT]);
      this.v4(v);
      this.v8(before);
      this.v5(v);
      this.v2(after);
      this.v9(before);
      this.v6();
      this.v3(after);
    }
    const v0 = voices[0],
      v1 = voices[1],
      v2 = voices[2],
      v6 = voices[VOICE_COUNT - 2],
      v7 = voices[VOICE_COUNT - 1];
    this.v1(v1);
    this.v7(v6);
    this.v4(v7);
    this.v8(v6);
    this.v5(v7);
    this.v2(v0);
    this.v9(v6);
    this.v6();
    this.e22(bus);
    if (effects) this.e22(effects);
    this.v7(v7);
    this.e23(bus);
    if (effects) this.e23(effects);
    this.v8(v7);
    this.e24(bus);
    if (effects) this.e24(effects);
    this.v3b(v0);
    this.v9(v7);
    this.e25(bus);
    if (effects) this.e25(effects);
    this.e26(bus);
    if (effects) this.e26(effects);
    this.m27();
    this.e27(bus);
    if (effects) this.e27(effects);
    this.m28();
    this.e28(bus);
    if (effects) this.e28(effects);
    this.m29();
    this.e29(bus);
    if (effects) this.e29(effects);
    this.m30();
    this.v3c(v0);
    this.e30(bus);
    if (effects) this.e30(effects);
    this.v4(v0);
    this.v1(v2);
  }
  // V1 names the directory entry of the instrument taken by the previous V1.
  v1(v) {
    this.entryTable = this.tableLatch;
    this.entryInstrument = this.instrumentLatch;
    this.instrumentLatch = v.instrument;
  }
  v2(v) {
    this.nextTable = this.entryTable;
    this.nextInstrument = this.entryInstrument;
    this.nextStart = v.konDelay !== 0;
    this.adsr1 = v.adsr1;
    this.pitch = v.pitch;
  }
  // V3A, V3B and V3C in one phase; the pitch was taken whole in V2 (V3A).
  v3(v) {
    this.v3b(v);
    this.v3c(v);
  }
  v3b(v) {
    this.brrByte = v.sample[v.block + v.byte] | 0;
    this.header = v.sample[v.block] | 0;
  }
  // The sample position of the instrument chosen in V1/V2: start or loop.
  jump(v) {
    const next = this.source(this.nextTable, this.nextInstrument, this.nextStart);
    v.sample = next.bytes;
    v.block = next.offset;
  }
  v4(v) {
    this.looped = 0;
    if (v.interpPos >= INTERP_GROUP) {
      this.decodeBrr(v);
      if ((v.byte += 2) >= BRR_BLOCK) {
        v.block += BRR_BLOCK;
        if (this.header & BRR_END) {
          this.jump(v);
          this.looped = v.bit;
        }
        v.byte = 1;
      }
    }
    v.interpPos = Math.min((v.interpPos & INTERP_FRACTION_MASK) + this.pitch, INTERP_MAX);
    this.voiceOutput(v, 0);
  }
  v5(v) {
    this.voiceOutput(v, 1);
    let ended = this.endedVoices | this.looped;
    if (v.konDelay === KEY_ON_DELAY) ended &= ~v.bit;
    this.endedBuffer = ended & BYTE_MASK;
  }
  v6() {
    this.outputBuffer = (this.output >> BYTE_BITS) & BYTE_MASK;
  }
  v7(v) {
    this.endedVoices = this.endedBuffer;
    this.envelopeBuffer = v.envelopeShown;
  }
  v8(v) {
    v.outputLevel = this.outputBuffer;
  }
  v9(v) {
    v.envelopeLevel = this.envelopeBuffer;
  }
  m27() {
    this.pmon = this.modulatedVoices & MODULATED_VOICES;
  }
  m28() {
    this.non = this.noiseVoices;
    this.eon = this.echoVoices;
    this.tableLatch = this.instrumentTable;
  }
  m29() {
    this.everyOther ^= 1;
    if (this.everyOther) this.newKon &= ~this.kon;
  }
  m30() {
    if (this.everyOther) {
      this.kon = this.newKon;
      this.koff = this.keyOff;
      this.latches++;
    }
    if (--this.counter < 0) this.counter = COUNTER_RANGE - 1;
    if (this.counterFires(this.noiseRate)) {
      const feedback = (this.noise << NOISE_TAP0_SHIFT) ^ (this.noise << NOISE_TAP1_SHIFT);
      this.noise = (feedback & NOISE_TOP_BIT) ^ (this.noise >> 1);
    }
  }
  e22(bus) {
    bus.historyPos = (bus.historyPos + 1) & FIR_TAP_MASK;
    bus.pointer = ((bus.start << BYTE_BITS) + bus.offset) & ECHO_ADDRESS_MASK;
    this.echoRead(bus, 0);
    bus.echoIn[0] = this.firTap(bus, 0, 0);
    bus.echoIn[1] = this.firTap(bus, 0, 1);
  }
  e23(bus) {
    bus.echoIn[0] += this.firTap(bus, 1, 0) + this.firTap(bus, 2, 0);
    bus.echoIn[1] += this.firTap(bus, 1, 1) + this.firTap(bus, 2, 1);
    this.echoRead(bus, 1);
  }
  e24(bus) {
    for (let ch = 0; ch < CHANNELS; ch++)
      bus.echoIn[ch] += this.firTap(bus, 3, ch) + this.firTap(bus, 4, ch) + this.firTap(bus, 5, ch); // magic-number-ok: FIR taps C3-C5
  }
  e25(bus) {
    for (let ch = 0; ch < CHANNELS; ch++) {
      const s = s16(bus.echoIn[ch] + this.firTap(bus, 6, ch)) + s16(this.firTap(bus, 7, ch)); // magic-number-ok: FIR taps C6/C7
      bus.echoIn[ch] = clamp16(s) & ~1;
    }
  }
  e26(bus) {
    bus.mainOut[0] = this.echoOutput(bus, 0);
    for (let ch = 0; ch < CHANNELS; ch++)
      bus.echoOut[ch] =
        clamp16(bus.echoOut[ch] + s16((bus.echoIn[ch] * this.echoFeedback) >> VOLUME_SHIFT)) & ~1;
  }
  e27(bus) {
    let l = bus.mainOut[0],
      r = this.echoOutput(bus, 1);
    bus.mainOut[0] = 0;
    bus.mainOut[1] = 0;
    if (this.mute) {
      l = 0;
      r = 0;
    }
    const out = bus.out;
    if (out && bus.outCount < out.length) {
      out[bus.outCount] = l;
      out[bus.outCount + 1] = r;
      bus.outCount += 2;
    }
  }
  e28(bus) {
    bus.writesOff = this.echoWritesOff;
  }
  e29(bus) {
    bus.start = this.echoStart;
    if (!bus.offset) bus.length = this.echoDelay << ECHO_DELAY_BYTES_SHIFT;
    bus.offset += ECHO_FRAME_BYTES;
    if (bus.offset >= bus.length) bus.offset = 0;
    this.echoWrite(bus, 0);
    bus.writesOff = this.echoWritesOff;
  }
  e30(bus) {
    this.echoWrite(bus, 1);
  }
  v3c(v) {
    if (this.pmon & v.bit)
      this.pitch +=
        ((this.output >> MODULATION_OUTPUT_SHIFT) * this.pitch) >> MODULATION_SCALE_SHIFT;
    if (v.konDelay) {
      if (v.konDelay === KEY_ON_DELAY) {
        this.jump(v);
        v.byte = 1;
        v.bufPos = 0;
        this.header = 0;
      }
      v.env = 0;
      v.hidden = 0;
      v.interpPos = --v.konDelay & KEY_ON_STEPS ? INTERP_GROUP : 0;
      this.pitch = 0;
    }
    // A silent envelope gives output 0 whatever the sample; the BRR decoding goes on.
    if (!v.env) this.output = 0;
    else {
      const sample = this.non & v.bit ? s16(this.noise * 2) : this.interpolate(v);
      this.output = ((sample * v.env) >> ENVELOPE_SHIFT) & ~1;
    }
    v.envelopeShown = v.env >> ENVELOPE_LEVEL_SHIFT;
    // Immediate silence at the block end without a loop, or on reset.
    if (this.reset || (this.header & (BRR_END | BRR_LOOP)) === BRR_END) {
      v.mode = RELEASE;
      v.env = 0;
    }
    if (this.everyOther) {
      if (this.koff & v.bit) v.mode = RELEASE;
      if (this.kon & v.bit) {
        v.konDelay = KEY_ON_DELAY;
        v.mode = ATTACK;
      }
    }
    if (!v.konDelay) this.envelope(v);
  }
  // Four taps of the Gaussian curve around the fractional position.
  interpolate(v) {
    const offset = (v.interpPos >> INTERP_GAUSS_SHIFT) & BYTE_MASK,
      buf = v.buf,
      at = (v.interpPos >> INTERP_SAMPLE_SHIFT) + v.bufPos;
    let out = (GAUSS[GAUSS_HALF - 1 - offset] * buf[at % RING_SAMPLES]) >> GAUSS_SHIFT;
    out += (GAUSS[2 * GAUSS_HALF - 1 - offset] * buf[(at + 1) % RING_SAMPLES]) >> GAUSS_SHIFT;
    out += (GAUSS[GAUSS_HALF + offset] * buf[(at + 2) % RING_SAMPLES]) >> GAUSS_SHIFT;
    out = s16(out);
    out += (GAUSS[offset] * buf[(at + GROUP_SAMPLES - 1) % RING_SAMPLES]) >> GAUSS_SHIFT;
    return clamp16(out) & ~1;
  }
  // Four values from two BRR bytes: range and filter of the block header (PDF 179).
  decodeBrr(v) {
    let nybbles = (this.brrByte << BYTE_BITS) | (v.sample[v.block + v.byte + 1] | 0);
    const header = this.header,
      shift = header >> BRR_RANGE_SHIFT,
      filter = header & BRR_FILTER_MASK,
      buf = v.buf;
    let pos = v.bufPos;
    const next = pos + GROUP_SAMPLES;
    v.bufPos = next >= RING_SAMPLES ? 0 : next;
    for (let k = 0; k < GROUP_SAMPLES; k++, pos++, nybbles <<= NIBBLE_BITS) {
      let s = s16(nybbles) >> (INT16_SHIFT - NIBBLE_BITS);
      s = (s << shift) >> 1;
      if (shift >= BRR_RANGE_INVALID) s = (s >> BRR_SIGN_ONLY_SHIFT) << BRR_SIGN_ONLY_SCALE;
      // The two previous samples (the ring holds doubled values).
      const p1 = buf[(pos + RING_SAMPLES - 1) % RING_SAMPLES],
        p2 = buf[(pos + RING_SAMPLES - 2) % RING_SAMPLES] >> 1;
      if (filter >= BRR_FILTER_2) {
        s += p1;
        s -= p2;
        if (filter === BRR_FILTER_2) {
          s += p2 >> 4; // magic-number-ok: filter 2 coefficient
          s += (p1 * -3) >> 6; // magic-number-ok: filter 2 coefficient
        } else {
          s += (p1 * -13) >> 7; // magic-number-ok: filter 3 coefficient
          s += (p2 * 3) >> 4; // magic-number-ok: filter 3 coefficient
        }
      } else if (filter) {
        s += p1 >> 1;
        s += -p1 >> 5; // magic-number-ok: filter 1 coefficient
      }
      buf[pos] = s16(clamp16(s) * 2);
    }
  }
  // Output 0 adds nothing: both sums are already clamped values.
  voiceOutput(v, ch) {
    if (!this.output) return;
    const amp = (this.output * v.volume[ch]) >> VOLUME_SHIFT,
      bus = this.bus;
    bus.mainOut[ch] = clamp16(bus.mainOut[ch] + amp);
    if (this.eon & v.bit) bus.echoOut[ch] = clamp16(bus.echoOut[ch] + amp);
    const effects = this.effects;
    if (!effects || this.musicVoices & v.bit) return;
    effects.mainOut[ch] = clamp16(effects.mainOut[ch] + amp);
    if (this.eon & v.bit) effects.echoOut[ch] = clamp16(effects.echoOut[ch] + amp);
  }
  echoOutput(bus, ch) {
    return clamp16(
      s16((bus.mainOut[ch] * this.mainVolume[ch]) >> VOLUME_SHIFT) +
        s16((bus.echoIn[ch] * this.echoVolume[ch]) >> VOLUME_SHIFT),
    );
  }
  // Tap i: history value i + 1 steps after the newest, coefficient Ci (PDF 177).
  firTap(bus, i, ch) {
    return (
      (bus.history[((bus.historyPos + i + 1) & FIR_TAP_MASK) * CHANNELS + ch] * this.fir[i]) >>
      FIR_SHIFT
    );
  }
  echoRead(bus, ch) {
    const a = bus.pointer + ch * 2,
      memory = bus.memory;
    bus.history[bus.historyPos * CHANNELS + ch] =
      s16(memory[a & ECHO_ADDRESS_MASK] | (memory[(a + 1) & ECHO_ADDRESS_MASK] << BYTE_BITS)) >> 1;
  }
  echoWrite(bus, ch) {
    if (!bus.writesOff) {
      const a = bus.pointer + ch * 2,
        value = bus.echoOut[ch];
      bus.memory[a & ECHO_ADDRESS_MASK] = value & BYTE_MASK;
      bus.memory[(a + 1) & ECHO_ADDRESS_MASK] = (value >> BYTE_BITS) & BYTE_MASK;
    }
    bus.echoOut[ch] = 0;
  }
  envelope(v) {
    let env = v.env;
    if (v.mode === RELEASE) {
      env -= RELEASE_STEP;
      if (env < 0) env = 0;
      v.env = env;
      return;
    }
    const adsr1 = this.adsr1;
    let data = v.adsr2,
      rate;
    if (adsr1 & ADSR_ENABLE) {
      if (v.mode >= DECAY) {
        env--;
        env -= env >> EXPONENTIAL_SHIFT;
        rate = data & SUSTAIN_RATE;
        if (v.mode === DECAY)
          rate = ((adsr1 >> DECAY_RATE_X2_SHIFT) & DECAY_RATE_X2) + DECAY_RATE_BASE;
      } else {
        rate = (adsr1 & ATTACK_RATE) * 2 + 1;
        env += rate < RATE_EVERY_SAMPLE ? ENVELOPE_STEP : ENVELOPE_FAST_ATTACK_STEP;
      }
    } else {
      data = v.gain;
      const mode = data >> GAIN_MODE_SHIFT;
      if (mode < GAIN_LINEAR_DECREASE) {
        env = data * DIRECT_GAIN_SCALE;
        rate = RATE_EVERY_SAMPLE;
      } else {
        rate = data & GAIN_RATE;
        if (mode === GAIN_LINEAR_DECREASE) env -= ENVELOPE_STEP;
        else if (mode === GAIN_EXPONENTIAL_DECREASE) {
          env--;
          env -= env >> EXPONENTIAL_SHIFT;
        } else {
          env += ENVELOPE_STEP;
          if (mode > GAIN_LINEAR_INCREASE && v.hidden >>> 0 >= BENT_LINE_KNEE)
            env += ENVELOPE_FINE_STEP - ENVELOPE_STEP;
        }
      }
    }
    // ADSR(2) and GAIN share the field position D7-D5 (sustain level, GAIN mode bits).
    if (env >> SUSTAIN_LEVEL_SHIFT === data >> SUSTAIN_LEVEL_FIELD_SHIFT && v.mode === DECAY)
      v.mode = SUSTAIN;
    v.hidden = env;
    if (env < 0 || env > ENVELOPE_MAX) {
      env = env < 0 ? 0 : ENVELOPE_MAX;
      if (v.mode === ATTACK) v.mode = DECAY;
    }
    if (this.counterFires(rate)) v.env = env;
  }
}
