// Recording of a browser session for replay (docs/STRATEGY.md, recording for the user's test
// run). The live game is deterministic for a given start: the seed of the H/V counter substitute,
// the start SRAM and the raw inputs at each pad read (the game's pointer control in
// src/game/pointer.mjs derives its state changes from them and from the game state). So the recording holds those raw
// inputs as a change list per pad read, plus a WRAM hash every CHECK_EVERY NMIs, so that a
// replay finds the first point where it differs.
//
// Raw input at a pad read: word (pad bits), keys (keyboard directions and A/X), mouse
// (sequence<<16 | y<<8 | x), buttons (pad bits of the mouse | left<<16 | right<<17 | back<<18)
// and wheel (sum of the wheel steps); the same packing as the shared memory (shared-input.mjs).
import { LiveGame } from '../video/live-game.mjs';
import { counterBytes } from '../platform/devices.mjs';
import { PAD_BIT, DIRECTIONS } from './controls.mjs';
import {
  BACK_HELD,
  MOUSE_BUTTON_SHIFT,
  MOUSE_BUTTONS_MASK,
  MOUSE_COUNTER_SHIFT,
  MOUSE_Y_SHIFT,
} from './shared-input.mjs';
import { toBase64, fromBase64, loadableSlot } from './save-file.mjs';
import { recordingStateHash } from '../storage/recording-image.mjs';
import { gameplaySettings, ORIGINAL_GAMEPLAY } from '../game/bugfixes.mjs';
import {
  DEBUG_ROOM_EVENT,
  DEBUG_ROOM_UNLOCK_EVENT,
  unlockDebugRoom,
  warpToDebugRoom,
} from './debug-room.mjs';
import { SAVE_SLOT_EVENTS, saveToSlot } from '../game/save-anywhere.mjs';
import { CREDITS_EVENT, requestCredits } from '../game/credits.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { LANGUAGES, ENGLISH } from '../data/language.mjs';
import { CHEAT_EVENTS } from '../game/cheat-settings.mjs';
import { applyCheats } from '../game/cheats.mjs';
import { VIDEO_STANDARDS } from '../constants/video-standard.mjs';

// A text language switch of the page (src/data/language.mjs), applied at a pad read.
export const languageEvent = (code) => 'language-' + code;
// The 50/60 Hz switch (src/constants/video-standard.mjs) as a pad-read event; only
// recordings of 2026-12-04 contain it. Newer recordings keep switches by picture
// (videoSwitches), because the game can read no pad for seconds.
export const videoEvent = (id) => 'video-' + id;

// Page events that change the game themselves (debug-room.mjs, save-anywhere.mjs, credits.mjs) are kept as
// [read, name]: they take effect before that pad read. Recordings without events stay valid.
const EVENTS = new Map([
  ...CHEAT_EVENTS.map((name, mask) => [
    name,
    (game) => {
      game.vm.cheats = mask;
    },
  ]),
  [DEBUG_ROOM_EVENT, (game) => warpToDebugRoom(game.memory.wram)],
  [DEBUG_ROOM_UNLOCK_EVENT, (game) => unlockDebugRoom(game.memory.wram)],
  [CREDITS_EVENT, (game) => requestCredits(game.vm)],
  ...SAVE_SLOT_EVENTS.map((name, slot) => [name, (game) => saveToSlot(game, slot)]),
  ...LANGUAGES.map((code) => [languageEvent(code), (game) => game.setLanguage(code)]),
  ...Object.keys(VIDEO_STANDARDS).map((id) => [
    videoEvent(id),
    (game) => game.setVideoStandard(id),
  ]),
]);
// Format 4 (2026-12-04) hashes the state without its scratch bytes: only the direct
// page bytes the scratch probe proved free of frame state count as scratch, including
// the low direct page, which format 3 left out whole. Formats 1 to 4 hashed other
// byte sets; such files still replay their inputs and events, but their checks are
// not compared. Format 5 (2026-12-05) also leaves out the text decoder's bit words.
// Format 6 (user decision 2026-12-08) hashes published record indices in place of
// content cursor addresses (docs/READABLE-GAME.md, phase 4); format 5 checks are not
// compared either. Format 7 (b-sequencer, user decision 2026-12-16) leaves out the port
// transport bytes (src/storage/recording-image.mjs); format 6 checks are not compared.
const RECORDING_FORMAT = 'shadowrun-recording-7',
  LEGACY_FORMATS = new Set([
    'shadowrun-recording-1',
    'shadowrun-recording-2',
    'shadowrun-recording-3',
    'shadowrun-recording-4',
    'shadowrun-recording-5',
    'shadowrun-recording-6',
  ]),
  CHECK_EVERY = 1000;
// The neutral input the game's pointer control reads (src/game/pointer.mjs).
export const unpackInput = (word, keys, mouse, buttons, wheel) => ({
  held: word,
  keyDirections: keys & DIRECTIONS,
  keyButtons: keys & (PAD_BIT.A | PAD_BIT.X),
  pointer: {
    seq: mouse >>> MOUSE_COUNTER_SHIFT,
    x: mouse & BYTE_MASK,
    y: (mouse >> MOUSE_Y_SHIFT) & BYTE_MASK,
  },
  pointerButtons: buttons & WORD_MASK,
  clicks: (buttons >> MOUSE_BUTTON_SHIFT) & MOUSE_BUTTONS_MASK, // MOUSE_LEFT and MOUSE_RIGHT as bits 0 and 1
  back: !!(buttons & BACK_HELD),
  wheel,
});

export class Recorder {
  constructor(
    seed,
    sram,
    gameplay = ORIGINAL_GAMEPLAY,
    language = ENGLISH,
    video = 'pal',
    { startSlot = null, standaloneMenus = false } = {},
  ) {
    this.gameplay = gameplaySettings(gameplay);
    this.language = language;
    // The video standard at the start and its switches as [picture, standard].
    this.video = video;
    this.videoSwitches = [];
    this.seed = seed;
    this.sram = sram ? sram.slice() : null;
    this.startSlot = startSlot;
    this.standaloneMenus = standaloneMenus;
    this.inputs = [];
    this.events = [];
    this.checks = [];
    this.reads = 0;
    this.last = null;
    this.nmis = 0;
  }
  // A 50/60 Hz switch applied at picture nmi, before its audio time.
  videoSwitch(nmi, id) {
    this.videoSwitches.push([nmi, id]);
  }
  // A page event applied just before the next pad read.
  event(name) {
    this.events.push([this.reads, name]);
  }
  // One pad read at NMI k with the raw input values.
  input(k, values) {
    const changed = !this.last || values.some((v, i) => v !== this.last[i]);
    if (changed) {
      this.inputs.push([this.reads, k, ...values]);
      this.last = values.slice();
    }
    this.reads++;
  }
  frame(nmi, wram) {
    this.nmis = nmi;
    if (nmi % CHECK_EVERY === 0) this.checks.push([nmi, recordingStateHash(wram)]);
  }
  toJSON() {
    return {
      format: RECORDING_FORMAT,
      gameplay: this.gameplay,
      language: this.language,
      video: this.video,
      videoSwitches: this.videoSwitches,
      seed: this.seed,
      sram: this.sram ? toBase64(this.sram) : null,
      ...(this.startSlot === null ? {} : { startSlot: this.startSlot }),
      ...(this.standaloneMenus ? { standaloneMenus: true } : {}),
      reads: this.reads,
      nmis: this.nmis,
      inputs: this.inputs,
      events: this.events,
      checks: this.checks,
    };
  }
}

export function parseRecording(text) {
  const data = JSON.parse(text);
  if (data?.format !== RECORDING_FORMAT && !LEGACY_FORMATS.has(data?.format))
    throw new Error('Not a Shadowrun recording (' + RECORDING_FORMAT + ').');
  const events = data.events ?? [],
    language = data.language ?? ENGLISH,
    // Recordings before the 50/60 Hz switch ran at 50 Hz.
    video = data.video ?? 'pal',
    videoSwitches = data.videoSwitches ?? [];
  if (
    !Number.isInteger(data.seed) ||
    !Array.isArray(data.inputs) ||
    !Array.isArray(data.checks) ||
    !Array.isArray(events) ||
    !LANGUAGES.includes(language) ||
    !Object.hasOwn(VIDEO_STANDARDS, video) ||
    (data.standaloneMenus !== undefined && typeof data.standaloneMenus !== 'boolean') ||
    !Array.isArray(videoSwitches) ||
    videoSwitches.some(
      (s) => !Number.isInteger(s?.[0]) || !Object.hasOwn(VIDEO_STANDARDS, s?.[1]),
    ) ||
    events.some((e) => !Number.isInteger(e?.[0]) || !EVENTS.has(e[1]))
  )
    throw new Error('Damaged recording.');
  const gameplay = gameplaySettings(
    data.gameplay === undefined ? ORIGINAL_GAMEPLAY : data.gameplay,
  );
  const sram = data.sram ? fromBase64(data.sram) : null;
  if (data.startSlot !== undefined && !loadableSlot(sram, data.startSlot, gameplay.fourSaveSlots))
    throw new Error('Damaged recording.');
  return {
    ...data,
    gameplay,
    language,
    video,
    videoSwitches,
    events,
    sram,
    checksCompared: data.format === RECORDING_FORMAT,
  };
}

// Replays a recording on the cartridge data up to NMI until (default: its end). Returns the game,
// the NMIs reached, the first check that differs ({nmi, expected, actual}) and the first pad read
// whose NMI differs from the recorded one (the replay left the recorded path there). With stop the
// replay ends at the first differing check. Checks of a format 1 recording are not compared
// (checksCompared false).
export function replayRecording(
  cartridge,
  recording,
  { until = recording.nmis, stop = false, onFrame = null, languages = {} } = {},
) {
  const inputs = recording.inputs,
    events = recording.events ?? [],
    checks = new Map(recording.checksCompared === false ? [] : recording.checks),
    switches = recording.videoSwitches ?? [];
  let read = 0,
    next = 0,
    nextEvent = 0,
    values = [0, 0, 0, 0, 0],
    game = null,
    mismatch = null,
    offPath = null;
  game = new LiveGame(cartridge, {
    gameplay: recording.gameplay === undefined ? ORIGINAL_GAMEPLAY : recording.gameplay,
    languages,
    language: recording.language ?? ENGLISH,
    video: recording.video ?? 'pal',
    onPicture: (nmi) => {
      for (const [at, id] of switches) if (at === nmi) game.setVideoStandard(id);
    },
    counter: counterBytes(recording.seed),
    sram: recording.sram ? recording.sram.slice() : null,
    startSlot: recording.startSlot,
    standaloneMenus: recording.standaloneMenus,
    input: (k) => {
      while (nextEvent < events.length && events[nextEvent][0] <= read)
        EVENTS.get(events[nextEvent++][1])(game);
      applyCheats(game);
      while (next < inputs.length && inputs[next][0] <= read) {
        const [at, nmi, ...v] = inputs[next];
        if (at === read && nmi !== k && !offPath) offPath = { read, expected: nmi, actual: k };
        values = v;
        next++;
      }
      read++;
      return unpackInput(...values);
    },
    onFrame: (f) => {
      const expected = checks.get(f.nmi);
      if (expected !== undefined && !mismatch) {
        const actual = recordingStateHash(game.memory.wram);
        if (actual !== expected) mismatch = { nmi: f.nmi, expected, actual };
      }
      onFrame?.(f);
    },
  });
  while (game.nmis < until && !(stop && mismatch)) game.step();
  return { game, nmis: game.nmis, mismatch, offPath };
}
