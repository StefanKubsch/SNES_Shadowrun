// The sequencer of decision 7 (docs/READABLE-GAME.md, phase 7 part B, b-sequencer): it
// plays the song and sound records of src/audio/sound-content.mjs on the mixer
// (src/audio/mixer.mjs) with named state, as the game's sound driver did (its routines
// named in brackets, docs/SOUND-DRIVER.md). The game calls its requests directly; the
// music beat is its state. tools/sequencer-reference.test.mjs compares it with the
// original driver instructions on the full request schedule, sample for sample.
//
// Time: the mixer's sample rate Ts (32 kHz, Book I PDF 173); every fourth Ts an 8 kHz
// clock steps two timers (PDF 164): the song timer, one song step per `tempo` clocks
// while a song plays, and the effect timer, one effect round per 20 clocks. A timer
// pulse wakes the sequencer, and so does every second Ts (a mixer latch) while a key-on
// waits. Woken, it runs passes of its main round until one changes nothing: a pass runs
// the pending song steps and effect rounds, keys voices on or off, and handles the
// request that woke it (one pass per request, user decision 2026-12-16).
//
// Mixer coupling: the sequencer is infinitely fast against the mixer. The mixer latches
// key-on and key-off only every second Ts (PDF 174), so a new key-on or key-off value
// waits until the previous one of the same kind is latched, and none overtakes an
// earlier one of the other kind. An echo flag value that enables echo writes waits until
// the mixer has latched the echo length last set, and the echo settings after it wait
// with it (the original driver cleared the echo area for longer than the old buffer).
import { VmFault } from '../vm/memory.mjs';
import { Mixer } from './mixer.mjs';
import {
  BYTE_MASK,
  WORD_MASK,
  BYTE_BITS,
  BYTE_SIGN,
  NIBBLE_MASK,
  NIBBLE_BITS,
} from '../constants/bits.mjs';

const VOICES = 8,
  TRACKS = 8,
  ALL = 0xff,
  NONE = 0xff,
  // One lag-free frame of 50 Hz in Ts; the 8 kHz clock every fourth Ts.
  SAMPLES_PER_FRAME = 640,
  SAMPLES_PER_CLOCK = 4,
  DEFAULT_OUTPUT_FRAMES = 16,
  // Effect timer period in 8 kHz clocks [$0200]; the timers count pulses in four bits.
  EFFECT_PERIOD = 0x14,
  COUNTER_MASK = 0x0f,
  TIMER_STAGES = 256;
// Echo flags: reset, mute, echo writes off and the noise clock (PDF 175); all set.
const FLAG_RESET = 0x80,
  FLAG_MUTE = 0x40,
  FLAG_ECHO_OFF = 0x20,
  FLAG_NOISE_CLOCK = 0x1f,
  FLAGS_ALL = 0xff,
  ECHO_DELAY_MASK = 0x0f,
  ECHO_DELAY_SHIFT = 11,
  ECHO_PAGE_OFF = 0xff,
  PITCH_MASK = 0x3fff;
// Sound flags [$07A0]: noise voice, echo voice, held, refused at equal rank, fixed
// pitch, glide mode in bits 6-7.
const NOISE = 0x01,
  ECHO = 0x02,
  HELD = 0x04,
  REFUSE_EQUAL = 0x08,
  FIXED_PITCH = 0x10,
  GLIDE_SHIFT = 6;
// Notes: semitone in the low nibble ($F = no note), octave in the high nibble; octave 5
// keeps the note table pitch.
const NO_NOTE_NIBBLE = 0x0f,
  BASE_OCTAVE = 5,
  SEMITONES = 12,
  NEXT_OCTAVE = 0x10,
  OCTAVE_MASK = 0xf0,
  // A glide step below note 0 [$0D1C]: semitone 11 one octave lower, as $FB + octave.
  BELOW_NOTE_0 = 0xfb;
// The two kinds of key settings; key-on waits while the voice's envelope level is still
// at least KEY_ON_LEVEL [$02FC].
const KEY_ON = 0,
  KEY_OFF = 1;
const KEY_ON_LEVEL = 0x1c;
// Song steps [$0A0D]: counted modulo 16; the tempo list every fourth step; the volume
// ramps at step 0; a beat every 0x60 steps.
const STEP_MASK = 15,
  TEMPO_LIST_MASK = 3,
  BEAT_STEPS = 0x60,
  TEMPO_LIST_END_WAIT = 0xff,
  CHANNEL_MAX = 0xff;
// Effect rounds [$0C89]: one voice per round, the main volume fade on round 0 of every
// fourth pass of the voices.
const FADE_ROUNDS = 4;
// Glide modes [$0D1C]: 1 every round, 2 every second (bit 7 toggles), 0 and 3 every
// fourth round (bits 6-7 count).
const GLIDE_MODE_MASK = 3,
  GLIDE_EVERY_SECOND = 2,
  GLIDE_EVERY_FOURTH = 3,
  GLIDE_ROUND_STEP = 0x40,
  GLIDE_ROUND_MASK = 0xc0,
  GLIDE_HALF = 0x80;
// Sound requests at volume [$0916]: no note; the left volume in the high nibble.
const NO_NOTE = 0xff,
  LEFT_NIBBLE = 0xf0;
// Output mode [$060D]: bit 7 stereo, else left and right averaged.
const STEREO = 0x80;
// Note volume [$0B55]: the volume nibble fills the high nibble, the low nibble is $F.
const NOTE_VOLUME_LOW = 0x0f;
// Vibrato [$0DBF]: 64 steps of a sine, 127 at its top; the high byte of a negative
// offset.
const SINE_STEPS = 64,
  SINE_TOP = 127,
  SINE_MASK = SINE_STEPS - 1,
  NEGATIVE_HIGH = 0xff;
export const VIBRATO_SINE = Int8Array.from({ length: SINE_STEPS }, (_, k) =>
  Math.trunc(SINE_TOP * Math.sin((2 * Math.PI * k) / SINE_STEPS)),
);
// A voice that plays no sample (a stray sound).
const NO_INSTRUMENT = -1;
const EMPTY = new Uint8Array(0);

const s8 = (v) => ((v & BYTE_MASK) ^ BYTE_SIGN) - BYTE_SIGN;
const xcn = (a) => ((a << NIBBLE_BITS) | (a >> NIBBLE_BITS)) & BYTE_MASK;
const bit = (n) => 1 << n;
// The pitch of a note table word shifted by octave (5 keeps it).
function octave(word, n) {
  let w = word;
  if (n > BASE_OCTAVE) for (; n !== BASE_OCTAVE; n = (n - 1) & BYTE_MASK) w = (w << 1) & WORD_MASK;
  else if (n < BASE_OCTAVE) for (; n !== BASE_OCTAVE; n = (n + 1) & BYTE_MASK) w >>= 1;
  return w;
}

// A timer of the 8 kHz clock: stage up to its period (0 = 256), pulses counted in four
// bits; switching it on clears both (PDF 164-166).
class Timer {
  constructor() {
    this.on = false;
    this.period = 0;
    this.stage = 0;
    this.count = 0;
  }
  start(on) {
    if (on && !this.on) {
      this.stage = 0;
      this.count = 0;
    }
    this.on = on;
  }
  clock() {
    if (!this.on) return false;
    this.stage = (this.stage + 1) % TIMER_STAGES;
    if (this.stage !== this.period) return false;
    this.stage = 0;
    this.count = (this.count + 1) & COUNTER_MASK;
    return true;
  }
  take() {
    const n = this.count;
    this.count = 0;
    return n;
  }
}

// What a voice plays and how the sequencer drives it.
class Voice {
  constructor(n) {
    this.n = n;
    this.bit = bit(n);
    // The settings keyed on with the voice [$0102 + 8 n].
    this.volume = [0, 0];
    this.pitch = 0;
    this.instrument = 0;
    this.adsr1 = 0;
    this.adsr2 = 0;
    this.gain = 0;
    this.duration = 0;
    this.release = 0;
    this.rank = 0;
    // The held note and its owner (track in bits 5-7, instrument in bits 0-4).
    this.note = NONE;
    this.owner = 0;
    this.basePitch = 0;
    this.vibratoPhase = 0;
    this.vibratoSpeed = 0;
    this.vibratoDepth = 0;
    this.glideTarget = 0;
    this.glideNote = 0;
    this.glideMode = 0;
    this.noteTable = null;
  }
}

// A song track: its patterns, the next pattern, the pattern it plays and where.
class Track {
  constructor(n) {
    this.n = n;
    this.patterns = [];
    this.next = 0;
    this.pattern = null;
    this.at = 0;
    this.duration = 0;
    this.voices = 0;
    this.voice = 0;
    this.left = 0;
    this.right = 0;
    this.rampLeft = 0;
    this.rampRight = 0;
  }
}

export class Sequencer {
  constructor(sets) {
    this.sets = sets;
    this.mixer = new Mixer((table, n, start) => this.instrument(n, start));
    this.voices = Array.from({ length: VOICES }, (_, n) => new Voice(n));
    this.tracks = Array.from({ length: TRACKS }, (_, n) => new Track(n));
    this.songTimer = new Timer();
    this.effectTimer = new Timer();
    this.phase = 0;
    this.samplesPerFrame = SAMPLES_PER_FRAME;
    this.frameFraction = 0;
    this.started = false;
    // Content loaded: the sound set, the song bank and the sample of each slot.
    this.set = null;
    this.bank = null;
    this.slots = [];
    // Mixer coupling: key and echo settings waiting for a latch.
    this.keyQueue = [];
    this.fresh = [false, false];
    this.echoQueue = [];
    this.echoDelay = 0;
    this.mainVolume = [0, 0];
    this.resetState();
  }
  // The state the driver's memory held after its start: all zero.
  resetState() {
    this.keyOnPending = 0;
    this.keyOffPending = 0;
    this.songVoices = 0;
    this.soundVoiceMask = 0;
    this.noiseVoices = 0;
    this.echoVoices = 0;
    this.output = 0;
    this.targetVolume = [0, 0];
    this.fadeSteps = [0, 0];
    this.fadeRound = 0;
    this.echoFactor = [0, 0];
    this.soundVolume = [0, 0];
    this.songVolume = [0, 0];
    this.lastSoundVoice = 0;
    this.bestVoice = 0;
    this.effectVoice = 0;
    this.musicBeat = 0;
    this.songNumber = 0;
    this.repeat = false;
    this.instrumentSounds = [];
    this.resetSong();
    // Pass bookkeeping: timer pulses taken and requests handled.
    this.taken = 0;
    this.handled = 0;
  }
  // The song state cleared by [$04AC].
  resetSong() {
    this.beat = 0;
    this.previousBeat = 0;
    this.beatStep = 0;
    this.beatCount = 0;
    this.tempo = 0;
    this.tempoList = [];
    this.tempoAt = 0;
    this.tempoWait = 0;
    this.activeTracks = 0;
    this.step = 0;
    for (const t of this.tracks) {
      t.patterns = [];
      t.next = 0;
      t.pattern = null;
      t.at = 0;
      t.duration = 0;
      t.voices = 0;
    }
  }

  // The sample record of instrument n of the loaded set, from its start or loop.
  instrument(n, start) {
    const i = this.set?.instruments[n];
    if (!i) return { bytes: EMPTY, offset: 0 };
    const sample = i.slot !== null ? this.slots[i.slot] : i.sample;
    return { bytes: this.set.samples[sample] ?? EMPTY, offset: start ? 0 : i.loop };
  }

  // Mixer coupling.
  key(kind, value) {
    if (this.keyQueue.length || this.fresh[kind]) {
      this.keyQueue.push(kind, value);
      return;
    }
    this.fresh[kind] = true;
    this.applyKey(kind, value);
  }
  applyKey(kind, value) {
    if (kind === KEY_ON) this.mixer.keyOn(value);
    else this.mixer.keyOff = value;
  }
  echoStale() {
    return this.mixer.bus.length !== (this.echoDelay & ECHO_DELAY_MASK) << ECHO_DELAY_SHIFT;
  }
  echo(kind, value) {
    if (kind === 'flags') this.flagsWritten(value);
    if (
      this.echoQueue.length ||
      (kind === 'flags' && !(value & FLAG_ECHO_OFF) && this.echoStale())
    ) {
      this.echoQueue.push(kind, value);
      return;
    }
    this.applyEcho(kind, value);
  }
  // Presentation hooks (src/browser/mix-buses.mjs): an echo flag value as written, and
  // the voices the effects bus leaves out (the song's).
  flagsWritten() {}
  musicVoices() {
    return this.songVoices;
  }
  applyEcho(kind, value) {
    const m = this.mixer;
    if (kind === 'flags') {
      m.reset = !!(value & FLAG_RESET);
      m.mute = !!(value & FLAG_MUTE);
      m.echoWritesOff = !!(value & FLAG_ECHO_OFF);
      m.noiseRate = value & FLAG_NOISE_CLOCK;
    } else if (kind === 'start') m.echoStart = value;
    else {
      this.echoDelay = value;
      m.echoDelay = value & ECHO_DELAY_MASK;
    }
  }
  setMainVolume(side, value) {
    this.mainVolume[side] = value;
    this.mixer.mainVolume[side] = s8(value);
  }
  // Echo volume = main volume * echo factor / 256 [$03C7/$03D5].
  echoVolume(side) {
    this.mixer.echoVolume[side] = s8((this.mainVolume[side] * this.echoFactor[side]) >> BYTE_BITS);
  }
  setPitch(v, word) {
    this.mixer.voices[v.n].pitch = word & PITCH_MASK;
  }

  // Audio time in Ts.
  advance(samples) {
    const m = this.mixer;
    for (let n = 0; n < samples; n++) {
      const latches = m.latches;
      if (m.effects) m.musicVoices = this.musicVoices();
      m.sample();
      const q = this.echoQueue;
      while (q.length && !(q[0] === 'flags' && !(q[1] & FLAG_ECHO_OFF) && this.echoStale()))
        this.applyEcho(q.shift(), q.shift());
      const latched = m.latches !== latches;
      if (latched) {
        const k = this.keyQueue;
        this.fresh[0] = this.fresh[1] = false;
        while (k.length && !this.fresh[k[0]]) {
          this.fresh[k[0]] = true;
          this.applyKey(k.shift(), k.shift());
        }
      }
      let pulse = false;
      if (++this.phase === SAMPLES_PER_CLOCK) {
        this.phase = 0;
        pulse = this.songTimer.clock();
        pulse = this.effectTimer.clock() || pulse;
      }
      if (this.started && (pulse || (latched && this.keyOnPending))) this.wake(null);
    }
  }
  frame() {
    const due = this.samplesPerFrame + this.frameFraction,
      whole = Math.floor(due);
    this.frameFraction = due - whole;
    this.advance(whole);
  }
  enableOutput(frames = DEFAULT_OUTPUT_FRAMES) {
    this.mixer.bus.out = new Int16Array(frames * SAMPLES_PER_FRAME * 2);
    this.mixer.bus.outCount = 0;
  }
  takeOutput() {
    const bus = this.mixer.bus,
      samples = bus.out.slice(0, bus.outCount);
    bus.outCount = 0;
    return samples;
  }

  // Passes of the main round until one changes nothing [$0244].
  wake(request) {
    for (;;) {
      const taken = this.taken,
        handled = this.handled,
        on = this.keyOnPending,
        off = this.keyOffPending;
      this.pass(request);
      request = null;
      if (
        taken === this.taken &&
        handled === this.handled &&
        on === this.keyOnPending &&
        off === this.keyOffPending
      )
        return;
    }
  }
  pass(request) {
    let n = this.songTimer.take();
    if (n) {
      this.taken++;
      for (; n; n--) {
        this.songStep();
        if (this.beat === this.previousBeat) this.musicBeat = this.beat;
        this.previousBeat = this.beat;
      }
    }
    n = this.effectTimer.take();
    if (n) {
      this.taken++;
      for (; n; n--) this.effectRound();
    }
    if (this.keyOnPending) {
      const keyed = this.keyOnVoices(this.keyOnPending);
      this.key(KEY_OFF, 0);
      this.key(KEY_ON, keyed);
      this.keyOnPending ^= keyed;
    } else if (this.keyOffPending) {
      this.key(KEY_ON, 0);
      this.key(KEY_OFF, this.keyOffPending);
      this.keyOffPending = 0;
    }
    if (!request) return;
    this.handled++;
    request();
  }
  // Key-on [$02FC]: a voice whose envelope is still loud waits; the others get their
  // settings. Returns the voices keyed on.
  keyOnVoices(pending) {
    let keyed = pending;
    for (const v of this.voices) {
      if (!(pending & v.bit)) continue;
      const m = this.mixer.voices[v.n];
      if (m.envelopeLevel >= KEY_ON_LEVEL) {
        keyed &= ~v.bit;
        continue;
      }
      m.volume[0] = s8(v.volume[0]);
      m.volume[1] = s8(v.volume[1]);
      m.pitch = v.pitch & PITCH_MASK;
      m.instrument = v.instrument;
      m.adsr1 = v.adsr1;
      m.adsr2 = v.adsr2;
      m.gain = v.gain;
    }
    this.mixer.noiseVoices = this.noiseVoices;
    this.mixer.echoVoices = this.echoVoices;
    return keyed;
  }

  // Requests of the game.
  start() {
    this.echo('flags', FLAGS_ALL);
    this.mixer.modulatedVoices = 0;
    this.songTimer.start(false);
    this.effectTimer.start(false);
    this.songTimer.take();
    this.effectTimer.take();
    this.effectTimer.period = EFFECT_PERIOD;
    this.effectTimer.start(true);
    this.resetState();
    this.stopAll();
    this.soundVoiceMask = ALL;
    this.started = true;
    this.wake(null);
  }
  run(handler) {
    if (!this.started) throw new VmFault('sound_player_not_started');
    this.wake(handler);
  }
  // Load sound set number (us: the US title song arrangement) [$0635, $0366].
  loadSet(number, us = false) {
    this.run(() => {
      const found = this.sets.find((s) => s.number === number);
      if (!found) throw new VmFault('sound_set_required', number);
      this.songVoices = ALL;
      this.key(KEY_OFF, ALL);
      this.echo('flags', FLAGS_ALL);
      this.echo('delay', 0);
      this.echo('start', ECHO_PAGE_OFF);
      this.stopAll();
      this.set = us && found.us ? found.us : found;
      this.bank = null;
      this.slots = [];
      const e = this.set.echo;
      this.echo('flags', FLAGS_ALL);
      this.mixer.echoVoices = 0;
      this.echo('delay', 0);
      this.echoVoices = 0;
      this.noiseVoices = 0;
      this.echoFactor = [e.left, e.right];
      this.mixer.echoFeedback = s8(e.feedback);
      this.echo('start', e.start);
      this.echo('delay', e.delay);
      e.fir.forEach((c, k) => (this.mixer.fir[k] = s8(c)));
      this.echo('flags', e.flags);
      this.echoVolume(1);
      this.echoVolume(0);
    });
  }
  // Load item id of the loaded set: a song bank or a sample into its slot [$097F].
  loadSamples(id) {
    this.run(() => {
      const item = this.set?.items.get(id);
      if (!item) throw new VmFault('sound_item_required', id);
      if (item.songs) this.bank = item.songs;
      else this.slots[item.slot] = item.sample;
    });
  }
  volume(levels) {
    this.run(() => {
      this.targetVolume = [levels & BYTE_MASK, levels >> BYTE_BITS];
      this.setMainVolume(0, levels & BYTE_MASK);
      this.setMainVolume(1, levels >> BYTE_BITS);
      this.echoVolume(1);
      this.echoVolume(0);
    });
  }
  volumeTarget(levels) {
    this.run(() => (this.targetVolume = [levels & BYTE_MASK, levels >> BYTE_BITS]));
  }
  fadeStep(steps) {
    this.run(() => (this.fadeSteps = [steps & BYTE_MASK, steps >> BYTE_BITS]));
  }
  song(word) {
    this.run(() => {
      this.songNumber = word & BYTE_MASK;
      this.repeat = !!((word >> BYTE_BITS) & 1);
      this.stopAll();
      this.startSong();
    });
  }
  sound(word) {
    this.run(() => this.playRequested(word & BYTE_MASK, word >> BYTE_BITS, this.soundVolume));
  }
  // The sound of the low byte at the left/right volume nibbles of the high byte [$0916].
  soundAtVolume(word) {
    this.run(() => {
      const high = word >> BYTE_BITS,
        left = high & LEFT_NIBBLE,
        right = high & NIBBLE_MASK;
      this.playRequested(word & BYTE_MASK, NO_NOTE, [
        (xcn(left) | left) >> 1,
        (xcn(right) | right) >> 1,
      ]);
    });
  }
  soundLevels(levels) {
    this.run(() => (this.soundVolume = [levels & BYTE_MASK, levels >> BYTE_BITS]));
  }
  songLevel(levels) {
    this.run(() => (this.songVolume = [levels & BYTE_MASK, levels >> BYTE_BITS]));
  }
  soundVoices(mask) {
    this.run(() => (this.soundVoiceMask = mask & BYTE_MASK));
  }
  outputMode(mode) {
    this.run(() => (this.output = mode & BYTE_MASK));
  }
  // The pitch word of the voices in the sound voice mask [$09E3].
  voicePitch(word) {
    this.run(() => {
      for (let n = VOICES - 1; n >= 0; n--)
        if (this.soundVoiceMask & bit(n)) this.setPitch(this.voices[n], word);
    });
  }

  // Stop the song and every song voice [$05A0, $04AC].
  stopAll() {
    this.stopSong();
    for (let n = VOICES - 1; n >= 0; n--) {
      const v = this.voices[n];
      if (this.songVoices & v.bit) {
        v.rank = 0;
        v.vibratoSpeed = 0;
      }
      this.tracks[n].voice = 0;
      this.lastSoundVoice = 0;
      v.note = NONE;
    }
    this.keyOffPending |= this.songVoices;
    this.keyOnPending &= ~this.songVoices & BYTE_MASK;
  }
  stopSong() {
    this.songTimer.start(false);
    if (this.songTimer.take()) this.taken++;
    this.resetSong();
    if (this.songNumber) for (const t of this.tracks) t.duration = 1;
  }
  // Start the song [$06AC].
  startSong() {
    if (!this.songNumber) return;
    for (const v of this.voices) {
      v.glideTarget = 0;
      v.glideMode = 0;
    }
    const entry = this.set.songTable[this.songNumber - 1];
    const song = entry === 'bank' ? this.bank?.[0] : this.set.songs[entry];
    if (!song) throw new VmFault('sound_song_required', this.songNumber);
    this.tempo = song.tempo;
    this.tempoList = song.tempoList;
    this.tempoAt = 0;
    this.instrumentSounds = song.sounds;
    song.tracks.forEach((patterns, n) => {
      const t = this.tracks[n];
      t.patterns = patterns ?? [];
      t.voices = song.voices[n];
      t.left = song.left[n];
      t.right = song.right[n];
      t.rampLeft = 0;
      t.rampRight = 0;
    });
    this.songTimer.period = this.tempo;
    this.songTimer.start(true);
    this.activeTracks = ALL;
    this.step = STEP_MASK;
    this.tempoWait = 1;
  }

  // A sound request [$070E]: from the sound voices, starting after the last sound's voice.
  playRequested(id, note, volume) {
    const voice = this.play(id, note, this.soundVoiceMask, this.lastSoundVoice, volume);
    if (voice.played) this.songVoices &= ~bit(voice.n) & BYTE_MASK;
    this.lastSoundVoice = voice.n;
  }
  // Choose a voice from candidates [$043F]: round robin after `after`, the lowest rank
  // wins, rank 0 at once.
  chooseVoice(candidates, after) {
    let n = after,
      rank = NONE;
    for (let k = 0; k < VOICES; k++) {
      n = (n + 1) % VOICES;
      if (!(candidates & bit(n)) || rank <= this.voices[n].rank) continue;
      this.bestVoice = n;
      rank = this.voices[n].rank;
      if (!rank) break;
    }
    if (rank === NONE) throw new VmFault('sound_voice_required', candidates);
    return { n: this.bestVoice, rank };
  }
  // Put sound id on a voice [$0776]. Returns the voice, whether it played and its flags.
  play(id, note, candidates, after, volume) {
    const s = this.set.sounds[id] ?? this.set.strays.get(id);
    if (!s) throw new VmFault('sound_record_required', id);
    const chosen = this.chooseVoice(candidates, after);
    if (chosen.rank > s.rank || (chosen.rank === s.rank && s.flags & REFUSE_EQUAL))
      return { n: chosen.n, played: false, flags: 0 };
    this.startSound(this.voices[chosen.n], s, note, volume);
    return { n: chosen.n, played: true, flags: s.flags };
  }
  // Start sound s on voice v [$07A0].
  startSound(v, s, note, volume) {
    this.key(KEY_OFF, v.bit);
    if (s.vibrato) {
      const vib = this.set.vibratos[s.vibrato - 1];
      v.vibratoPhase = vib.phase;
      v.vibratoSpeed = vib.rate;
      v.vibratoDepth = vib.depth;
    } else v.vibratoSpeed = 0;
    let left = (s.volume * volume[0]) >> BYTE_BITS,
      right = (s.volume * volume[1]) >> BYTE_BITS;
    if (!(this.output & STEREO)) left = right = (right + left) >> 1;
    v.volume = [left, right];
    let pitch;
    if (!(s.flags & FIXED_PITCH) && (note & NIBBLE_MASK) !== NO_NOTE_NIBBLE) {
      const mode = s.flags >> GLIDE_SHIFT;
      let from = note;
      v.glideMode = mode;
      if (mode) {
        v.glideNote = v.glideTarget;
        v.glideTarget = note;
        if (v.glideNote) from = v.glideNote;
        else v.glideMode = 0;
      } else {
        v.glideTarget = 0;
        v.glideMode = 0;
      }
      if (s.notes === null || (from & NIBBLE_MASK) >= SEMITONES)
        throw new VmFault('sound_note_required', note);
      v.noteTable = this.set.noteTables[s.notes];
      pitch = octave(v.noteTable[from & NIBBLE_MASK], from >> NIBBLE_BITS);
    } else pitch = s.pitch;
    v.pitch = pitch;
    v.instrument = s.instrument ?? NO_INSTRUMENT;
    v.adsr1 = s.adsr1;
    v.adsr2 = s.adsr2;
    v.gain = s.gain;
    v.release = s.release;
    v.basePitch = pitch;
    v.duration = s.duration;
    this.noiseVoices = (this.noiseVoices & ~v.bit) | (s.flags & NOISE ? v.bit : 0);
    this.echoVoices = (this.echoVoices & ~v.bit) | (s.flags & ECHO ? v.bit : 0);
    this.keyOnPending |= v.bit;
    this.songVoices |= v.bit;
    v.rank = s.flags & HELD || v.duration ? s.rank : 0;
    v.note = NONE;
  }
  // Release voice v [$0491]: its release envelope, else a key-off.
  release(v) {
    v.rank = 0;
    if (v.release) this.mixer.voices[v.n].adsr2 = v.release;
    else this.keyOffPending |= v.bit;
  }

  // One song step [$0A0D].
  songStep() {
    this.step = (this.step + 1) & STEP_MASK;
    if (!(this.step & TEMPO_LIST_MASK)) {
      this.tempoWait = (this.tempoWait - 1) & BYTE_MASK;
      if (!this.tempoWait) this.tempoEvents();
    }
    for (const t of this.tracks) {
      t.duration = (t.duration - 1) & BYTE_MASK;
      if (!t.duration) this.trackEvents(t);
    }
    let a = (this.beatStep + 1) & BYTE_MASK;
    if (a === BEAT_STEPS) {
      this.beatCount = (this.beatCount + 1) & BYTE_MASK;
      this.beat = this.beatCount;
      a = 0;
    }
    this.beatStep = a;
    if (!this.activeTracks && this.repeat) {
      this.stopSong();
      this.startSong();
    }
    this.ramps();
  }
  // The tempo list up to its next wait [$0A1C].
  tempoEvents() {
    for (;;) {
      const e = this.tempoList[this.tempoAt];
      if (!e) {
        this.tempoWait = TEMPO_LIST_END_WAIT;
        return;
      }
      this.tempoAt++;
      if (e.wait !== undefined) {
        this.tempoWait = (e.wait + 1) & BYTE_MASK;
        return;
      }
      if (e.tempo !== undefined) {
        this.tempo = e.tempo;
        this.songTimer.period = e.tempo;
        continue;
      }
      const t = this.tracks[e.track];
      if (e.ramp) {
        t.rampLeft = e.left;
        t.rampRight = e.right;
      } else {
        t.left = e.left;
        t.right = e.right;
        t.rampLeft = 0;
        t.rampRight = 0;
      }
    }
  }
  // The events of track t up to its next wait [$0A91, $0B1E].
  trackEvents(t) {
    for (;;) {
      if (!t.pattern) {
        t.pattern = t.patterns[t.next] ?? null;
        if (!t.pattern) {
          this.activeTracks &= ~bit(t.n) & BYTE_MASK;
          return;
        }
        t.next++;
        t.at = 0;
        this.beatCount = 0;
        this.beat = 0;
      }
      const e = t.pattern[t.at++];
      if (!e) {
        t.pattern = null;
        continue;
      }
      if (e.wait !== undefined) {
        t.duration = (e.wait + 1) & BYTE_MASK;
        return;
      }
      if (e.note !== undefined) this.note(t, e);
      else if (e.release !== undefined) this.noteOff(t, e);
      else this.bend(t, e.bend);
    }
  }
  // A note of track t [$0B55].
  note(t, e) {
    const level = (e.volume << NIBBLE_BITS) | NOTE_VOLUME_LOW,
      volume = [
        (((level * t.left) >> BYTE_BITS) * this.songVolume[0]) >> BYTE_BITS,
        (((level * t.right) >> BYTE_BITS) * this.songVolume[1]) >> BYTE_BITS,
      ];
    const voice = this.play(this.instrumentSounds[e.instrument], e.note, t.voices, t.voice, volume);
    t.voice = voice.n;
    if (voice.flags & HELD) {
      const v = this.voices[voice.n];
      v.owner = ((xcn(t.n) << 1) & BYTE_MASK) | e.instrument;
      v.note = e.note;
    }
  }
  // Release the note of track t if a voice holds it [$0BB1].
  noteOff(t, e) {
    const owner = ((xcn(t.n) << 1) & BYTE_MASK) | e.instrument;
    for (let n = VOICES - 1; n >= 0; n--) {
      const v = this.voices[n];
      if (e.release !== v.note || v.owner !== owner) continue;
      v.note = NONE;
      this.keyOnPending &= ~v.bit & BYTE_MASK;
      this.release(v);
      return;
    }
  }
  // Bend the voices of track t: pitch * factor / 256 [$0C07].
  bend(t, factor) {
    const low = factor & BYTE_MASK,
      high = factor >> BYTE_BITS;
    for (let n = VOICES - 1; n >= 0; n--) {
      const v = this.voices[n];
      if (v.note === NONE || (xcn(v.owner >> 1) & (TRACKS - 1)) !== t.n) continue;
      const lo = v.basePitch & BYTE_MASK,
        hi = v.basePitch >> BYTE_BITS;
      let w = ((lo * low) >> BYTE_BITS) | (((hi * high) & BYTE_MASK) << BYTE_BITS);
      w = (lo * high + w) & WORD_MASK;
      w = (hi * low + w) & WORD_MASK;
      this.setPitch(v, w);
    }
  }
  // Track volume ramps at song step 0 [$0C5E].
  ramps() {
    if (this.step) return;
    const ramp = (t, step, side) => {
      if (!step) return;
      let a = step + t[side];
      if (step & BYTE_SIGN) {
        if (a > BYTE_MASK) a &= BYTE_MASK;
        else {
          t[side === 'left' ? 'rampLeft' : 'rampRight'] = 0;
          a = 0;
        }
      } else if (a > BYTE_MASK) {
        t[side === 'left' ? 'rampLeft' : 'rampRight'] = 0;
        a = CHANNEL_MAX;
      }
      t[side] = a;
    };
    for (let n = TRACKS - 1; n >= 0; n--) ramp(this.tracks[n], this.tracks[n].rampRight, 'right');
    for (let n = TRACKS - 1; n >= 0; n--) ramp(this.tracks[n], this.tracks[n].rampLeft, 'left');
  }

  // One effect round [$0C89]: the fade on round 0, then the voice of the round.
  effectRound() {
    this.effectVoice = (this.effectVoice + 1) % VOICES;
    if (!this.effectVoice) this.fade();
    const v = this.voices[this.effectVoice];
    if (this.keyOnPending & v.bit) return;
    if (v.duration) {
      v.duration = (v.duration - 1) & WORD_MASK;
      if (!v.duration) this.release(v);
    }
    if (v.vibratoSpeed) this.vibrato(v);
    if (v.glideMode) this.glide(v);
  }
  // Every fourth round, move the main volume towards its target [$03E3].
  fade() {
    this.fadeRound = (this.fadeRound + 1) % FADE_ROUNDS;
    if (this.fadeRound) return;
    for (const side of [0, 1]) {
      const now = this.mainVolume[side],
        goal = this.targetVolume[side];
      if (now === goal) continue;
      let a;
      if (now > goal) {
        a = now - this.fadeSteps[side];
        if (a < 0 || a < goal) a = goal;
      } else {
        a = now + this.fadeSteps[side];
        if (a > BYTE_MASK || a >= goal) a = goal;
      }
      this.setMainVolume(side, a);
      this.echoVolume(side);
    }
  }
  // Glide voice v by a semitone towards its target note [$0D1C].
  glide(v) {
    const mode = v.glideMode & GLIDE_MODE_MASK;
    if (mode === 0 || mode === GLIDE_EVERY_FOURTH) {
      v.glideMode = (v.glideMode + GLIDE_ROUND_STEP) & BYTE_MASK;
      if (v.glideMode & GLIDE_ROUND_MASK) return;
    } else if (mode === GLIDE_EVERY_SECOND) {
      v.glideMode ^= GLIDE_HALF;
      if (v.glideMode & GLIDE_HALF) return;
    }
    const octaveBits = v.glideNote & OCTAVE_MASK;
    let note = v.glideNote;
    if (note !== v.glideTarget) {
      let n;
      if (note > v.glideTarget) {
        n = ((note & NIBBLE_MASK) - 1) & BYTE_MASK;
        if (n & BYTE_SIGN) n = BELOW_NOTE_0;
      } else {
        n = (note & NIBBLE_MASK) + 1;
        if (n === SEMITONES) n = NEXT_OCTAVE;
      }
      note = (n + octaveBits) & BYTE_MASK;
      v.glideNote = note;
    }
    this.setPitch(v, octave(v.noteTable[note & NIBBLE_MASK], note >> NIBBLE_BITS));
    if (v.glideTarget === v.glideNote) v.glideMode = 0;
  }
  // Vibrato of voice v from the sine [$0DBF].
  vibrato(v) {
    v.vibratoPhase = (v.vibratoPhase + v.vibratoSpeed) & WORD_MASK;
    let a = VIBRATO_SINE[(v.vibratoPhase >> BYTE_BITS) & SINE_MASK],
      high = 0;
    if (a < 0) {
      const p = -a * v.vibratoDepth;
      a = -(((p >> BYTE_BITS) << 1) | ((p >> (BYTE_BITS - 1)) & 1)) & BYTE_MASK;
      if (a) high = NEGATIVE_HIGH;
    } else {
      const p = a * v.vibratoDepth;
      a = (((p >> BYTE_BITS) << 1) | ((p >> (BYTE_BITS - 1)) & 1)) & BYTE_MASK;
    }
    const low = a + (v.basePitch & BYTE_MASK),
      hi = ((v.basePitch >> BYTE_BITS) + high + (low >> BYTE_BITS)) & BYTE_MASK;
    this.setPitch(v, (hi << BYTE_BITS) | (low & BYTE_MASK));
  }
}
