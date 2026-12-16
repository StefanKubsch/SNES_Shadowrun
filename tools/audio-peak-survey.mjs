// Peak survey of the original sound (tool only; docs/AUDIO-OUTPUT.md, "Programme
// peak survey"). The fixed presentation gain AUDIO_HEADROOM is a worst-case bound
// for adversarial full-scale input. This tool measures the peaks the game's own
// songs and sound effects actually reach, so that volume controls above the
// current level can be sized from programme material.
//
// The game boots to the first room on the new-game route of sound-apu-schedule.mjs.
// Songs then start through the game's own routines (setMusicMode; the title
// directory through loadSoundDirectory and startSong with the levels the game
// sends), and sound effects through the table 80:C4B3 with level FF at the centre
// and at both pan extremes (one channel then carries about twice the centre level).
// Each render passes through the playback output exactly as the AudioWorklet does:
// Int16 / 0x8000, the default PAL circuit with its presentation gain, and bypass.
//
// Usage: node tools/audio-peak-survey.mjs [--seconds 150] [--json out.json]
import { writeFileSync } from 'node:fs';
import { cartridge } from './cartridge-harness.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { Apu } from '../src/apu/apu.mjs';
import { counterBytes } from '../src/platform/devices.mjs';
import { sendApuCommand } from '../src/apu/apu-command.mjs';
import {
  loadSampleSet,
  loadSoundDirectory,
  setMusicMode,
  startSong,
} from '../src/apu/music-mode.mjs';
import { tableOrMemoryWord } from '../src/data/named-tables.mjs';
import { soundState } from '../src/state/sound.mjs';
import { AudioPlaybackOutput, RENDER_QUANTUM } from '../src/browser/audio-output.mjs';
import { APUIO0 } from '../src/constants/hardware-registers.mjs';
import {
  APU_COMMAND_SONG,
  APU_COMMAND_SONG_LEVEL,
  APU_COMMAND_SOUND,
  APU_COMMAND_SOUND_LEVEL,
  APU_COMMAND_SOUND_VOICES,
  APU_COMMAND_VOLUME_TARGET,
  APU_FULL_VOLUME,
  SOUND_DIRECTORY_GAME,
  SOUND_DIRECTORY_TITLE,
} from '../src/constants/sound-commands.mjs';

const args = process.argv.slice(2),
  option = (name, fallback) => {
    const at = args.indexOf(name);
    return at < 0 ? fallback : args[at + 1];
  };
const SECONDS = Number(option('--seconds', 150)),
  JSON_OUT = option('--json', null),
  FRAMES_PER_SECOND = 50,
  INT16_SCALE = 0x8000,
  // Boot: the new-game route of sound-apu-schedule.mjs up to the first room. Start
  // taps on the title and menu, A taps through the opening dialog, then a walk.
  COUNTER_SEED = 12345,
  BOOT_NMIS = 5300,
  START_FROM = 3000,
  DIALOG_FROM = 3400,
  WALK_FROM = 5200,
  START_PERIOD = 150,
  DIALOG_PERIOD = 60,
  WALK_PERIOD = 90,
  TAP_FRAMES = 4,
  PAD_START = 0x1000,
  PAD_A = 0x0080,
  DIRECTIONS = [0x0800, 0x0100, 0x0400, 0x0200],
  MS_PER_SECOND = 1000,
  DB_PER_DECADE = 20,
  DECIMALS = 5,
  // Silence after a render: the circuit delay plus eight render quanta of filter tail.
  TAIL_QUANTA = 8,
  // Songs 1-12 of the game directory, songs 1-2 of the title directory.
  GAME_SONGS = 12,
  TITLE_SONGS = 2,
  // The game's song level and the level and voices of a sound effect at full level.
  SONG_LEVELS = 0x2020,
  EFFECT_LEVEL = 0xff,
  ALL_VOICES = 0xff,
  SOUND_EFFECTS = 0x80c4b3,
  SOUND_EFFECT_COUNT = 27,
  SAMPLE_SET_FLAG = 0x8000,
  SOUND_HIGH_BYTE = 0xff00,
  EFFECT_SECONDS = 4,
  // 80:C416 at level FF: centre weights 63/64, the pan extremes 0/127.
  PANS = {
    centre: (((EFFECT_LEVEL * 64) >> 8) << 8) | ((EFFECT_LEVEL * 63) >> 8),
    right: ((EFFECT_LEVEL * 127) >> 8) << 8,
    left: (EFFECT_LEVEL * 127) >> 8,
  },
  // Combination: every effect at both pan extremes over the loudest songs.
  COMBINATION_SONGS = 3,
  COMBINATION_GAP_FRAMES = 25;

const route = (k) =>
  k >= START_FROM && k < DIALOG_FROM
    ? k % START_PERIOD < TAP_FRAMES
      ? PAD_START
      : 0
    : k >= DIALOG_FROM && k < WALK_FROM
      ? k % DIALOG_PERIOD < TAP_FRAMES
        ? PAD_A
        : 0
      : k >= WALK_FROM
        ? DIRECTIONS[Math.floor(k / WALK_PERIOD) % DIRECTIONS.length]
        : 0;

const apu = new Apu(),
  game = new LiveGame(cartridge, { apu, pad: route, counter: counterBytes(COUNTER_SEED) });
while (game.nmis < BOOT_NMIS) game.step();
// The game stops between two frames, possibly inside a picture register pair, so
// the commands go straight to the APU ports instead of through the device bus.
const mem = game.memory,
  { wram } = mem,
  port = {
    read: (address, width) => {
      let value = 0;
      for (let n = 0; n < width; n++) value |= apu.cpuRead(address - APUIO0 + n) << (8 * n); // magic-number-ok: bits per byte
      return value;
    },
    write: (address, value, width) => apu.cpuWrite(address - APUIO0, value, width),
  };
apu.enableOutput(1);

// One measurement: raw DSP peak and the peak after the playback output (circuit
// enabled and bypassed), both including the presentation gain.
class Meter {
  constructor() {
    this.circuit = new AudioPlaybackOutput();
    this.bypass = new AudioPlaybackOutput({ enabled: false });
    this.raw = 0;
    this.analog = 0;
    this.dry = 0;
    this.sumSquares = 0;
    this.pairs = 0;
    this.left = new Float32Array(RENDER_QUANTUM);
    this.right = new Float32Array(RENDER_QUANTUM);
    this.pending = [];
  }
  push(samples) {
    for (let i = 0; i < samples.length; i += 2) {
      const l = samples[i] / INT16_SCALE,
        r = samples[i + 1] / INT16_SCALE;
      this.raw = Math.max(this.raw, Math.abs(l), Math.abs(r));
      this.sumSquares += l * l + r * r;
      this.pairs++;
      this.pending.push(l, r);
      if (this.pending.length === RENDER_QUANTUM * 2) this.flush();
    }
  }
  flush() {
    const n = this.pending.length / 2;
    if (!n) return;
    for (const [output, key] of [
      [this.circuit, 'analog'],
      [this.bypass, 'dry'],
    ]) {
      const left = new Float32Array(n),
        right = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        left[i] = this.pending[2 * i];
        right[i] = this.pending[2 * i + 1];
      }
      output.process(left, right);
      for (let i = 0; i < n; i++)
        this[key] = Math.max(this[key], Math.abs(left[i]), Math.abs(right[i]));
    }
    this.pending.length = 0;
  }
  result(name) {
    this.flush();
    // Settle the circuit's delay line and filter tail with silence.
    this.push(
      new Int16Array(this.circuit.circuit.delaySamples * 2 + RENDER_QUANTUM * 2 * TAIL_QUANTA),
    );
    this.flush();
    const db = (x) => (x > 0 ? Number((DB_PER_DECADE * Math.log10(x)).toFixed(2)) : -Infinity);
    return {
      name,
      rawPeak: Number(this.raw.toFixed(DECIMALS)),
      rawPeakDb: db(this.raw),
      rmsDb: db(Math.sqrt(this.sumSquares / Math.max(1, 2 * this.pairs))),
      outputPeakDb: db(this.analog),
      bypassPeakDb: db(this.dry),
      headroomDb: -db(Math.max(this.analog, this.dry)),
    };
  }
}

function render(frames, meter, each = null) {
  for (let f = 0; f < frames; f++) {
    each?.(f);
    apu.frame();
    meter.push(apu.takeOutput());
  }
}
const silence = () => {
  sendApuCommand(wram, port, APU_COMMAND_SONG, 0);
  render(FRAMES_PER_SECOND, new Meter());
};
function playEffect(index, levels) {
  const state = soundState(wram),
    sound = tableOrMemoryWord(mem, SOUND_EFFECTS + index * 2);
  if (sound !== state.loadedSet && sound & SAMPLE_SET_FLAG) {
    state.loadedSet = sound;
    loadSampleSet(mem, port, sound);
  }
  sendApuCommand(wram, port, APU_COMMAND_SOUND_LEVEL, levels);
  if (state.voiceMask !== ALL_VOICES) {
    state.voiceMask = ALL_VOICES;
    sendApuCommand(wram, port, APU_COMMAND_SOUND_VOICES, ALL_VOICES);
  }
  sendApuCommand(wram, port, APU_COMMAND_SOUND, sound | SOUND_HIGH_BYTE);
  return sound;
}

const songs = [],
  effects = [],
  combinations = [];
const started = Date.now(),
  songFrames = SECONDS * FRAMES_PER_SECOND;

for (let song = 1; song <= GAME_SONGS; song++) {
  setMusicMode(mem, port, song);
  const meter = new Meter();
  render(songFrames, meter);
  songs.push({ directory: 'game', song, ...meter.result(`game song ${song}`) });
}
silence();
for (let index = 0; index < SOUND_EFFECT_COUNT; index++)
  for (const [pan, levels] of Object.entries(PANS)) {
    const meter = new Meter(),
      sound = playEffect(index, levels);
    render(EFFECT_SECONDS * FRAMES_PER_SECOND, meter);
    effects.push({
      effect: index * 2,
      sound,
      pan,
      ...meter.result(`effect ${index * 2} ${pan}`),
    });
  }
const loudest = [...songs]
  .sort((a, b) => b.rawPeak - a.rawPeak)
  .slice(0, COMBINATION_SONGS)
  .map((s) => s.song);
for (const song of loudest) {
  setMusicMode(mem, port, song);
  const meter = new Meter(),
    pans = [PANS.left, PANS.right],
    shots = SOUND_EFFECT_COUNT * pans.length;
  render(shots * COMBINATION_GAP_FRAMES, meter, (f) => {
    if (f % COMBINATION_GAP_FRAMES) return;
    const shot = f / COMBINATION_GAP_FRAMES;
    playEffect(shot % SOUND_EFFECT_COUNT, pans[Math.floor(shot / SOUND_EFFECT_COUNT) % 2]);
  });
  combinations.push({ song, ...meter.result(`game song ${song} with every effect`) });
}
silence();
loadSoundDirectory(mem, port, SOUND_DIRECTORY_TITLE);
for (let song = 1; song <= TITLE_SONGS; song++) {
  startSong(mem, port, song);
  sendApuCommand(wram, port, APU_COMMAND_SONG_LEVEL, SONG_LEVELS);
  sendApuCommand(wram, port, APU_COMMAND_VOLUME_TARGET, APU_FULL_VOLUME);
  const meter = new Meter();
  render(songFrames, meter);
  songs.push({ directory: 'title', song, ...meter.result(`title song ${song}`) });
}
loadSoundDirectory(mem, port, SOUND_DIRECTORY_GAME);

const all = [...songs, ...effects, ...combinations],
  worst = all.reduce((a, b) => (b.headroomDb < a.headroomDb ? b : a)),
  report = {
    seconds: SECONDS,
    presentationGain: new AudioPlaybackOutput().presentationGain,
    durationSeconds: Math.round((Date.now() - started) / MS_PER_SECOND),
    worst: { name: worst.name, headroomDb: worst.headroomDb },
    songs,
    effects,
    combinations,
  };
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 2) + '\n');
const NAME_WIDTH = 34,
  VALUE_WIDTH = 7;
const row = (r) =>
  `${r.name.padEnd(NAME_WIDTH)} raw ${String(r.rawPeakDb).padStart(VALUE_WIDTH)} dBFS  rms ${String(r.rmsDb).padStart(VALUE_WIDTH)}  out ${String(r.outputPeakDb).padStart(VALUE_WIDTH)}  bypass ${String(r.bypassPeakDb).padStart(VALUE_WIDTH)}  headroom ${String(r.headroomDb).padStart(VALUE_WIDTH)} dB`;
for (const r of songs) console.log(row(r));
const effectPeaks = new Map();
for (const r of effects)
  if (!effectPeaks.has(r.effect) || effectPeaks.get(r.effect).headroomDb > r.headroomDb)
    effectPeaks.set(r.effect, r);
for (const r of effectPeaks.values()) console.log(row(r));
for (const r of combinations) console.log(row(r));
console.log(`worst: ${worst.name}, headroom ${worst.headroomDb} dB; ${report.durationSeconds} s`);
