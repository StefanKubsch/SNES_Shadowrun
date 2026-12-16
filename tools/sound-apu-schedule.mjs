// Request schedules for comparing sound players (tools and tests only; docs/READABLE-GAME.md,
// phase 7 part B, b-sequencer). A schedule is a list of requests in the game's terms:
//   ['f']                     one frame of audio time (one NMI)
//   ['start']                 the player starts (the IPL driver upload of 81:F07F)
//   ['set', number, us]       load sound set number (0 the game's, 3 the title's; us: the
//                             US title song arrangement), 81:F092
//   ['samples', id]           load item id of the loaded set (a song bank or a sample
//                             set), 81:F130
//   [name, parameter]         a named request of src/platform/audio/driver-commands.mjs
//                             (volume, volumeTarget, fadeStep, song, sound, soundLevels,
//                             soundAtVolume, songLevel, soundVoices, outputMode, voicePitch)
//
// playRequests runs a schedule on SNES audio units (src/platform/audio/apu.mjs) through
// the port protocol with one driver pass per request (user decision 2026-12-16): the
// parameter and command bytes go to the ports without running the driver, and only the
// token write runs it, so a request is the main loop round in which the driver reads
// it. A sample set or song bank load is one pass (the no-op command 09) and its bytes
// go straight to the sound processor memory. Set loads run command 01 with its pairs,
// which the driver reads inside the command.
//
// bootRequests decodes the CPU port traffic of a live cold start into requests;
// syntheticRequests covers what the boot does not reach: all songs, sample sets and
// sounds of the game set, a synthetic song with the song format paths the game data
// lacks, the volume and voice requests, and the title set with its silent sound 2E.
// Requests the game never makes (sound sequences, driver commands 00, 09 to 0C, 0E, 11 to
// 13, 15 to 17 and 19) and invalid song bytes (the E0 pattern end) are left out (user
// decision 2026-12-16).
import { readFileSync } from 'node:fs';
import { cartridge } from './cartridge-harness.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { Apu } from '../src/platform/audio/apu.mjs';
import { DRIVER_COMMAND } from '../src/platform/audio/driver-commands.mjs';
import { usTitleArrangement } from '../src/platform/audio/title-arrangement.mjs';
import { soundLayout } from '../src/platform/audio/sound-layout.mjs';
import { soundSets } from '../src/audio/sound-content.mjs';
import { readWav } from '../src/platform/audio/brr.mjs';
import { counterBytes } from '../src/platform/devices.mjs';
import { SOUND_DIRECTORY_TITLE as TITLE_SET } from '../src/constants/sound-commands.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  WORD_MASK,
  HEX_RADIX,
  BYTE_HEX_DIGITS,
  NIBBLE_BITS,
} from '../src/constants/bits.mjs';

const asset = (name) => new URL(`../assets/${name}`, import.meta.url);
// The CPU port traffic and the NMIs of a live cold start (src/video/live-game.mjs): logo,
// intro and title, Start on the title and in the menu (a new game), A taps through the
// opening dialog, then a walk in the first room (the route of tools/golden/scenarios.mjs,
// new-game).
const COUNTER_SEED = 12345,
  SCHEDULE_NMIS = 6000;
const DIRECTIONS = [0x0800, 0x0100, 0x0400, 0x0200];
const START_FROM = 3000,
  A_FROM = 3400,
  WALK_FROM = 5200,
  START_EVERY = 150,
  A_EVERY = 60,
  TAP_FRAMES = 4,
  WALK_FRAMES = 90,
  START_BUTTON = 0x1000,
  A_BUTTON = 0x0080;
const NEW_GAME_ROUTE = (k) =>
  k >= START_FROM && k < A_FROM
    ? k % START_EVERY < TAP_FRAMES
      ? START_BUTTON
      : 0
    : k >= A_FROM && k < WALK_FROM
      ? k % A_EVERY < TAP_FRAMES
        ? A_BUTTON
        : 0
      : k >= WALK_FROM
        ? DIRECTIONS[Math.floor(k / WALK_FRAMES) % DIRECTIONS.length]
        : 0;

// Ports of the protocol (81:F007, 81:F03A, IPL of Book I appendix D, PDF 237/238).
const TOKEN_PORT = 0,
  COMMAND_PORT = 1,
  PARAMETER_PORT = 2,
  PARAMETER_HIGH_PORT = 3,
  WORD_WIDTH = 2;
const IPL_READY = [0xaa, 0xbb],
  IPL_START = 0xcc,
  DRIVER_ARAM = 0x0200,
  DRIVER_READY = 0xca;
// Command 09 of the driver is a RET: the pass of a sample load.
const PASS_ONLY = 0x09;
const NAMES = Object.fromEntries(Object.entries(DRIVER_COMMAND).map(([name, n]) => [n, name]));

// The sound content: the sets the player can load, and the driver bytes.
export function soundContent(extra = []) {
  return {
    sets: [...cartridge.gameContent.soundDirectories, ...extra],
    driver: cartridge.gameContent.soundDriver,
  };
}
// The bytes a list sends after its destination word.
export function listBytes(list) {
  const out = [];
  for (const { bytes, fill, word } of list.chunks)
    if (bytes) out.push(...bytes);
    else for (let n = 0; n < fill; n++) out.push(word & BYTE_MASK, word >> BYTE_BITS);
  return Uint8Array.from(out);
}
const baseList = (set, us) => (us ? usTitleArrangement(set.base) : set.base);
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);

// The requests of the live cold start, decoded from the CPU's port writes.
export function bootRequests(content = soundContent()) {
  const writes = [],
    apu = new Apu(),
    write = apu.cpuWrite.bind(apu),
    frame = apu.frame.bind(apu);
  apu.cpuWrite = (port, value, width = 1) => {
    const before = apu.state;
    write(port, value, width);
    writes.push(['w', port, value, width, before, apu.state]);
  };
  apu.frame = () => {
    writes.push(['f']);
    return frame();
  };
  const game = new LiveGame(cartridge, {
    apu,
    pad: NEW_GAME_ROUTE,
    counter: counterBytes(COUNTER_SEED),
  });
  while (game.nmis < SCHEDULE_NMIS) game.step();
  return decodeRequests(writes, content);
}

// Port writes ['w', port, value, width, state before, state after] and frames to
// requests. A command writes its parameter word to port 2, the command to port 1 and the
// token to port 0; a pair writes port 1, port 2 and the token. Set loads and sample loads
// are named by the content whose bytes they send.
export function decodeRequests(writes, content) {
  const out = [];
  let parameter = null,
    command = null,
    first = null,
    second = null,
    load = null,
    current = null;
  const finish = () => {
    const data = Uint8Array.from(load.data.slice(0, load.total));
    if (load.command === DRIVER_COMMAND.upload) {
      const found = content.sets.flatMap((set) =>
        (set.number === TITLE_SET ? [false, true] : [false]).map((us) => ({
          set,
          us,
          list: baseList(set, us),
        })),
      );
      const match = found.find(
        (f) => f.list.destination === load.destination && same(listBytes(f.list), data),
      );
      if (!match) throw Error('sound_request_set_unknown');
      current = match.set;
      out.push(['set', match.set.number, match.us]);
    } else {
      const item = current?.items.find(
        (i) => i.list.destination === load.destination && same(listBytes(i.list), data),
      );
      if (!item) throw Error('sound_request_samples_unknown');
      out.push(['samples', item.id]);
    }
    load = null;
  };
  for (const e of writes) {
    if (e[0] === 'f') {
      out.push(['f']);
      continue;
    }
    const [, port, value, width, before, after] = e;
    if (before === 'ipl') {
      if (after === 'driver') out.push(['start']);
      continue;
    }
    if (port === PARAMETER_PORT && width === WORD_WIDTH) parameter = value;
    else if (port === PARAMETER_PORT) second = value;
    else if (port === COMMAND_PORT) [command, first] = [value, value];
    if (port !== TOKEN_PORT) continue;
    if (parameter !== null) {
      if (command === DRIVER_COMMAND.upload || command === DRIVER_COMMAND.transfer)
        load = { command, total: parameter, destination: null, data: [] };
      else if (NAMES[command]) out.push([NAMES[command], parameter]);
      else throw Error('sound_request_command_unknown ' + command);
    } else if (first !== null && second !== null) {
      if (!load) throw Error('sound_request_pair_unexpected');
      if (load.destination === null) load.destination = first | (second << BYTE_BITS);
      else load.data.push(first, second);
      if (load.destination !== null && load.data.length >= load.total) finish();
    }
    parameter = command = first = second = null;
  }
  return out;
}

// One request through the protocol, the driver run only by the token write.
function send(apu, command, parameter) {
  const token = (apu.io.cpuIn[TOKEN_PORT] + 1) & BYTE_MASK;
  apu.io.cpuWrite(PARAMETER_PORT, parameter & BYTE_MASK);
  apu.io.cpuWrite(PARAMETER_HIGH_PORT, (parameter >> BYTE_BITS) & BYTE_MASK);
  apu.io.cpuWrite(COMMAND_PORT, command);
  apu.cpuWrite(TOKEN_PORT, token);
  if (apu.cpuRead(TOKEN_PORT) !== token) throw Error('apu_echo_missing ' + command);
}
function pair(apu, a, b) {
  const token = (apu.io.cpuIn[TOKEN_PORT] + 1) & BYTE_MASK;
  apu.io.cpuWrite(COMMAND_PORT, a);
  apu.io.cpuWrite(PARAMETER_PORT, b);
  apu.cpuWrite(TOKEN_PORT, token);
  if (apu.cpuRead(TOKEN_PORT) !== token) throw Error('apu_echo_missing pair');
}
// The IPL upload of the driver and its start (81:EFA5).
function start(apu, driver) {
  if (apu.cpuRead(TOKEN_PORT) !== IPL_READY[0] || apu.cpuRead(COMMAND_PORT) !== IPL_READY[1])
    throw Error('apu_ipl_not_ready');
  apu.cpuWrite(COMMAND_PORT, 1);
  apu.cpuWrite(PARAMETER_PORT, DRIVER_ARAM, WORD_WIDTH);
  apu.cpuWrite(TOKEN_PORT, IPL_START);
  for (let n = 0; n < driver.length; n++) {
    apu.cpuWrite(COMMAND_PORT, driver[n]);
    apu.cpuWrite(TOKEN_PORT, n & BYTE_MASK);
  }
  apu.cpuWrite(COMMAND_PORT, 0);
  apu.cpuWrite(PARAMETER_PORT, DRIVER_ARAM, WORD_WIDTH);
  apu.cpuWrite(TOKEN_PORT, (driver.length + 1) & BYTE_MASK);
  if (apu.cpuRead(COMMAND_PORT) !== DRIVER_READY) throw Error('apu_driver_not_ready');
  apu.cpuWrite(TOKEN_PORT, 0);
}

// Plays a schedule on every unit alike. The units remember their loaded set.
export function playRequests(apus, schedule, content = soundContent()) {
  for (const e of schedule)
    for (const apu of apus) {
      const [kind, value, us] = e;
      if (kind === 'f') apu.frame();
      else if (kind === 'start') start(apu, content.driver);
      else if (kind === 'set') {
        const set = content.sets.find((s) => s.number === value),
          list = baseList(set, us),
          data = listBytes(list);
        apu.soundSet = set;
        send(apu, DRIVER_COMMAND.upload, list.total);
        pair(apu, list.destination & BYTE_MASK, list.destination >> BYTE_BITS);
        for (let n = 0; n < data.length; n += 2) pair(apu, data[n], data[n + 1] ?? 0);
      } else if (kind === 'samples') {
        const item = apu.soundSet.items.find((i) => i.id === value);
        send(apu, PASS_ONLY, 0);
        apu.ram.set(listBytes(item.list), item.list.destination);
      } else if (Object.hasOwn(DRIVER_COMMAND, kind)) send(apu, DRIVER_COMMAND[kind], value);
      else throw Error('sound_request_unknown ' + kind);
    }
}

// The synthetic song 13 of the synthetic set (item F2), with the paths the game data
// lacks: a tempo list with a tempo event and ramps up to saturation, pitch bends, a note
// release without a release envelope, glide modes 1 to 3 (also downwards across note 0),
// empty tracks and the repeat after the end of all tracks.
const SYNTHETIC_SET = 1,
  SYNTHETIC_SONG = 13,
  SYNTHETIC_BANK = 'F2',
  SYNTHETIC_TEMPO = 0x20;
const SONG_PIECES = [
  { track: [5, 6] },
  { track: [7] },
  { track: [] },
  {
    tempo: [
      'w 2',
      't 48',
      'w 1',
      'v 0 64 80',
      'r 1 1 127 127',
      'w 3',
      'r 1 2 129 129',
      'w 4',
      'w 0',
    ],
  },
  {
    pattern: [
      'n 30 1 1',
      'w 4',
      'o 30 1',
      'w 2',
      'n 40 2 2',
      'w 3',
      'n 3B 2 2',
      'w 3',
      'b 03 40',
      'w 3',
      'b 05 C0',
      'w 2',
    ],
  },
  { pattern: ['n 34 3 3', 'w 5', 'n 52 3 3', 'w 6', 'n 20 4 4', 'w 2', 'o 20 4', 'w 1'] },
  { pattern: ['n 20 1 1', 'w 127', 'w 127', 'w 127', 'n 45 2 0', 'w 8'] },
];
const SONG_TRACKS = [1, 2, 3, 3, 3, 3, 3, 3],
  SONG_TEMPO_LIST = 4,
  SONG_VOICES = ['01', '02', '04', '08', '10', '20', '40', '80'],
  SONG_LEVELS = [0x60, 0x50, 0x40, 0x30, 0x70, 0x70, 0x70, 0x70],
  SONG_SOUND_COUNT = 32,
  // Song instrument 0 plays game sound 10; instruments 1 to 4 the four synthetic sounds.
  BASE_SOUND = 0x10;
// The synthetic sounds: four held notes with glide mode 0 to 3 in the flags for the
// song (the first releases without a release envelope), and a noise sound, which no game
// sound is.
const SYNTHETIC_FLAGS = ['04', '44', '84', 'C4', '01'],
  SYNTHETIC_RELEASE = ['00', '1F', '1F', '1F', '1F'],
  SONG_INSTRUMENTS = 4,
  SYNTHETIC_VOLUME = 0x60,
  SYNTHETIC_DURATION = 0x40,
  SYNTHETIC_RANK = 0x10;
const hex2 = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(BYTE_HEX_DIGITS, '0');

// The synthetic set: the game set with the synthetic sounds and song 13 as item F2.
export function syntheticSet(records = JSON.parse(readFileSync(asset('vm-sound.json')))) {
  const game = records.sets.find((s) => s.number === 0),
    base = game.sounds[BASE_SOUND],
    first = game.sounds.length;
  const sounds = SYNTHETIC_FLAGS.map((flags, k) => ({
    vibrato: 0,
    volume: SYNTHETIC_VOLUME,
    pitch: '1000',
    instrument: base.instrument,
    adsr1: '8F',
    adsr2: 'E0',
    gain: '00',
    release: SYNTHETIC_RELEASE[k],
    duration: SYNTHETIC_DURATION,
    flags,
    rank: SYNTHETIC_RANK,
    notes: 0,
  }));
  const song = {
    song: {
      tempo: SYNTHETIC_TEMPO,
      tracks: SONG_TRACKS,
      tempo_list: SONG_TEMPO_LIST,
      voices: SONG_VOICES,
      left: SONG_LEVELS,
      right: SONG_LEVELS,
      sounds: Array.from({ length: SONG_SOUND_COUNT }, (_, k) =>
        hex2(k >= 1 && k <= SONG_INSTRUMENTS ? first + k - 1 : BASE_SOUND),
      ),
    },
  };
  return {
    ...game,
    number: SYNTHETIC_SET,
    sounds: [...game.sounds, ...sounds],
    song_table: [...game.song_table, 'bank'],
    items: [...game.items, { id: SYNTHETIC_BANK, songs: [song, ...SONG_PIECES] }],
  };
}
const samplePcm = (records) => {
  const samples = {};
  for (const [n, s] of records.samples.entries())
    samples[s.file] = readWav(readFileSync(asset(s.file)), n);
  return samples;
};
// The synthetic set's layout for the SNES player.
export function syntheticLayout(records = JSON.parse(readFileSync(asset('vm-sound.json')))) {
  return soundLayout(
    { samples: records.samples, sets: [syntheticSet(records)] },
    samplePcm(records),
  )[0];
}
// The sets of the content and the synthetic set for the sequencer (src/audio/sequencer.mjs).
export function sequencerSets(records = JSON.parse(readFileSync(asset('vm-sound.json')))) {
  return soundSets(
    { samples: records.samples, sets: [...records.sets, syntheticSet(records)] },
    samplePcm(records),
  );
}
// Plays a schedule on a sequencer: each request calls it directly.
export function playSequencer(sequencer, schedule) {
  for (const [kind, value, us] of schedule)
    if (kind === 'f') sequencer.frame();
    else if (kind === 'start') sequencer.start();
    else if (kind === 'set') sequencer.loadSet(value, us);
    else if (kind === 'samples') sequencer.loadSamples(value);
    else if (Object.hasOwn(DRIVER_COMMAND, kind)) sequencer[kind](value);
    else throw Error('sound_request_unknown ' + kind);
}

const SONG_COUNT = 12,
  SONG_ITEM_BASE = 0xff,
  REPEAT = 0x0100,
  SONG_FRAMES = 150,
  SAMPLE_SETS = [0x2f, 0x33, 0x37],
  SONG_WITH_SETS = 3,
  MAX_LEVEL = 0x7f7f,
  LEVEL_STEP = 0x0101,
  FULL_NOTE = 0xff,
  // Notes of the sound requests: octaves 2 to 5, semitones 0 to 11 in steps of 7.
  FIRST_OCTAVE = 2,
  OCTAVES = 4,
  SEMITONES = 12,
  NOTE_SPREAD = 7,
  NO_NOTE = 0x0f,
  LONG_EVERY = 5,
  LONG_FRAMES = 6,
  VOLUME_SOUNDS = 0x30,
  VOLUME_SPREAD = 0x37,
  VOICE_COUNT = 8,
  ALL_VOICES = 0xff,
  STEREO = 0x80,
  TITLE_SONG = 1,
  // The game sound the intro requests at volume 0 while the title set is loaded.
  TITLE_SILENT_SOUND = 0x2e;

// The fixed request order after the boot (a started player).
export function syntheticRequests(set = syntheticSet()) {
  const out = [],
    frames = (n) => {
      for (let k = 0; k < n; k++) out.push(['f']);
    },
    request = (name, parameter = 0) => out.push([name, parameter]);
  out.push(['set', SYNTHETIC_SET, false]);
  request('outputMode', 0); // bit 7 clear: left and right averaged
  // Each song with the sample sets its music mode loads (81:F1FA; an id the set lacks
  // loads nothing) and its bank.
  for (let song = 1; song <= SONG_COUNT; song++) {
    for (const m of set.modes)
      if (parseInt(m.mode, HEX_RADIX) === song && set.items.some((i) => i.id === m.item))
        out.push(['samples', parseInt(m.item, HEX_RADIX)]);
    out.push(['samples', SONG_ITEM_BASE - song]);
    request('song', song | REPEAT);
    frames(SONG_FRAMES);
  }
  for (const id of SAMPLE_SETS) out.push(['samples', id]);
  request('song', SONG_WITH_SETS);
  frames(40); // magic-number-ok: frames of the song with its sample sets
  for (let id = 0; id < set.sounds.length; id++) {
    request('soundLevels', (MAX_LEVEL - id * LEVEL_STEP) & MAX_LEVEL);
    const note =
      id & 1 || set.sounds[id].notes === null
        ? FULL_NOTE
        : id & 2
          ? NO_NOTE
          : ((FIRST_OCTAVE + ((id >> 2) % OCTAVES)) << NIBBLE_BITS) |
            ((id * NOTE_SPREAD) % SEMITONES);
    request('sound', (note << BYTE_BITS) | id);
    frames(id % LONG_EVERY === 0 ? LONG_FRAMES : 1);
  }
  for (let id = 0; id < VOLUME_SOUNDS; id++) {
    request('soundAtVolume', (((id * VOLUME_SPREAD) & BYTE_MASK) << BYTE_BITS) | id);
    request('soundVoices', 1 << (id % VOICE_COUNT));
    frames(2);
  }
  request('soundVoices', ALL_VOICES);
  request('outputMode', STEREO);
  request('song', 2);
  frames(60); // magic-number-ok: frames of song 2
  request('song', 4); // magic-number-ok: song 4
  frames(30); // magic-number-ok: frames of song 4
  request('voicePitch', 0x1234); // magic-number-ok: a pitch word for all voices
  frames(20); // magic-number-ok: frames with the pitch
  request('volumeTarget', 0x3030); // magic-number-ok: fade target
  request('fadeStep', 0x0303); // magic-number-ok: fade step
  frames(80); // magic-number-ok: frames of the fade
  request('volumeTarget', MAX_LEVEL);
  request('fadeStep', 0x0505); // magic-number-ok: fade step
  frames(80); // magic-number-ok: frames of the fade
  request('volume', 0x5060); // magic-number-ok: main volume
  request('fadeStep', WORD_MASK);
  request('volumeTarget', 0);
  frames(20); // magic-number-ok: frames of the fade
  request('songLevel', 0x8040); // magic-number-ok: song levels
  request('song', 5 | REPEAT); // magic-number-ok: song 5
  frames(200); // magic-number-ok: frames of song 5
  request('song', 0);
  frames(10); // magic-number-ok: frames after the stop
  out.push(['samples', parseInt(SYNTHETIC_BANK, HEX_RADIX)]);
  request('song', SYNTHETIC_SONG | REPEAT);
  frames(700); // magic-number-ok: frames of the synthetic song with its repeats
  // The title set: the title song, the silent sound 2E on it, then the US arrangement.
  out.push(['set', TITLE_SET, false]);
  request('songLevel', 0x2020); // magic-number-ok: the game's song levels
  request('song', TITLE_SONG | REPEAT);
  frames(120); // magic-number-ok: frames before the silent sound
  request('soundAtVolume', TITLE_SILENT_SOUND);
  frames(400); // magic-number-ok: frames with the held voice
  request('soundAtVolume', TITLE_SILENT_SOUND);
  frames(100); // magic-number-ok: frames after the second request
  out.push(['set', TITLE_SET, true]);
  request('song', TITLE_SONG);
  frames(200); // magic-number-ok: frames of the US arrangement
  return out;
}
