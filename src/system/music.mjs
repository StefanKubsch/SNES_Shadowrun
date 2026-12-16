// Music modes, songs and sample sets (81:EF47, 81:F229, 81:F1FA, 81:F130, 81:F092).
//
// A music mode starts its song, loads the sample sets its mode list names and sets the
// song level and volume. The sound set (the game's or the title's; src/audio/
// sound-content.mjs) names its mode list and items; the sound player
// (src/audio/sequencer.mjs) loads and plays them.
import { accessorPort, soundOf } from './hardware-port.mjs';
import { soundState } from '../state/sound.mjs';
import { SOUND_DIRECTORY_TITLE, FULL_VOLUME } from '../constants/sound-commands.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { VmFault } from '../vm/memory.mjs';

// A sample set word with bit 15 set is loaded; bits 0-7 are the set id.
const LOAD_FLAG = WORD_SIGN,
  // A mode also loads the set 80FF minus its mode byte and restarts the song with 01xx.
  MODE_SET_BASE = 0x80ff,
  SONG_REPEAT = 0x0100,
  // A music mode then sets these left/right song levels.
  SONG_LEVELS = 0x2020,
  // The audio start: no music, main volume 0.
  NO_MUSIC = 0xffff,
  START_VOLUME = 0;

// The loaded sound set at index (from 1, as the directory pointer word holds it).
function soundSet(mem, index) {
  const set = mem.gameContent?.soundSets?.[index - 1];
  if (!set) throw new VmFault('sound_directory_required', index);
  return set;
}
const currentSet = (mem) => soundSet(mem, soundState(mem.wram).directory.offset);

// Load the sample set word (bit 15 set; 81:F130) from the current set; an id the set
// lacks loads nothing.
export function loadSampleSet(mem, port, set) {
  const id = set & BYTE_MASK;
  if (set & LOAD_FLAG && currentSet(mem).items.has(id)) soundOf(port).loadSamples(id);
}

// Store the mode byte and load every sample set its mode list names (81:F1FA).
function loadModeSamples(mem, port, mode) {
  const state = soundState(mem.wram);
  state.modeByte = mode;
  for (const entry of currentSet(mem).modes)
    if (entry.mode === state.modeByte) loadSampleSet(mem, port, LOAD_FLAG | entry.item);
  return state.modeByte;
}

// Load the mode's sample sets and the set 80FF minus it; returns the mode byte.
function loadSongSamples(mem, port, songByte) {
  const loaded = loadModeSamples(mem, port, songByte);
  loadSampleSet(mem, port, (MODE_SET_BASE - loaded) & WORD_MASK);
  return loaded;
}

// Load the sound set number (0 the game's, 3 the title's; 81:F092): the directory
// pointer holds its index from 1. At 60 Hz the title's set plays the US title song
// arrangement.
export function loadSoundDirectory(mem, port, number, { sixtyHz = false } = {}) {
  const index = (mem.gameContent?.soundSets?.findIndex((d) => d.number === number) ?? -1) + 1;
  soundSet(mem, index);
  soundState(mem.wram).directory.offset = index;
  soundOf(port).loadSet(number, sixtyHz && number === SOUND_DIRECTORY_TITLE);
}

// Switch the music to mode (81:EF47).
export function setMusicMode(mem, port, mode) {
  const sound = soundOf(port);
  soundState(mem.wram).music = mode;
  // 81:F25A: stop the song; a nonzero mode loads its samples and restarts it.
  sound.song(0);
  const modeByte = mode & BYTE_MASK;
  if (modeByte !== 0) sound.song(loadSongSamples(mem, port, modeByte) | SONG_REPEAT);
  sound.songLevel(SONG_LEVELS);
  sound.volumeTarget(FULL_VOLUME);
}

// Start the song in the low byte of song (81:F229): stop the song; a nonzero song
// loads its samples and set 80FF minus it, then starts.
export function startSong(mem, port, song) {
  soundOf(port).song(0);
  const songByte = song & BYTE_MASK;
  if (songByte !== 0) soundOf(port).song(loadSongSamples(mem, port, songByte));
}

// Start the audio (81:EF07): no music, the sound player started, main volume
// 0 and the song level 20/20. m is the scene runtime (src/system/scene-runtime.mjs).
export function startAudio(m) {
  soundState(m.wram).music = NO_MUSIC;
  m.audio.start();
  m.audio.volume(START_VOLUME);
  m.audio.songLevel(SONG_LEVELS);
}

// 81:EF47 for lifted callers without the JSL frame: switch the music to the mode.
export function setMusicModeInPlace(h, mode) {
  setMusicMode(h.a.mem, accessorPort(h.a), mode);
}
