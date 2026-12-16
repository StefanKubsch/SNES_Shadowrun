// Music modes, songs and sample sets (81:EF47, 81:F229, 81:F1FA, 81:F130, 81:F092).
//
// A music mode starts its song, loads the sample sets its mode list names and sets the
// song level and volume. The sound directory (the game's or the title's) names its mode
// list and sample sets; the loaded directory records come from src/platform/audio/sound-records.mjs
// soundRecords. The audio player (src/platform/audio/) sends the requests and the
// sample data to the sound driver.
import {
  playSongRequest,
  setSongLevel,
  setVolumeTarget,
} from '../platform/audio/driver-commands.mjs';
import { transferSampleSet, uploadSoundDirectory } from '../platform/audio/sample-transfer.mjs';
import { startSoundDriver } from '../platform/audio/driver-start.mjs';
import { accessorPort } from './hardware-port.mjs';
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

// The loaded sound directory at index (from 1, as the directory pointer word holds it).
function soundDirectory(mem, index) {
  const directory = mem.gameContent?.soundDirectories?.[index - 1];
  if (!directory) throw new VmFault('sound_directory_required', index);
  return directory;
}
const currentDirectory = (mem) => soundDirectory(mem, soundState(mem.wram).directory.offset);

// Load the sample set word (bit 15 set; 81:F130) from the current directory.
export function loadSampleSet(mem, port, set) {
  if (set & LOAD_FLAG) transferSampleSet(mem.wram, port, currentDirectory(mem), set & BYTE_MASK);
}

// Store the mode byte and load every sample set its mode list names (81:F1FA).
function loadModeSamples(mem, port, mode) {
  const state = soundState(mem.wram);
  state.modeByte = mode;
  for (const entry of currentDirectory(mem).modes)
    if (entry.mode === state.modeByte) loadSampleSet(mem, port, LOAD_FLAG | entry.item);
  return state.modeByte;
}

// Load the mode's sample sets and the set 80FF minus it; returns the mode byte.
function loadSongSamples(mem, port, songByte) {
  const loaded = loadModeSamples(mem, port, songByte);
  loadSampleSet(mem, port, (MODE_SET_BASE - loaded) & WORD_MASK);
  return loaded;
}

// Load the sound directory number (0 the game's, 3 the title's; 81:F092): the directory
// pointer holds its index from 1, and its base list goes to the audio player. At 60 Hz
// the title's directory plays the US title song arrangement.
export function loadSoundDirectory(mem, port, number, { sixtyHz = false } = {}) {
  const index =
      (mem.gameContent?.soundDirectories?.findIndex((d) => d.number === number) ?? -1) + 1,
    directory = soundDirectory(mem, index);
  soundState(mem.wram).directory.offset = index;
  uploadSoundDirectory(mem.wram, port, directory, sixtyHz && number === SOUND_DIRECTORY_TITLE);
}

// Switch the music to mode (81:EF47).
export function setMusicMode(mem, port, mode) {
  const { wram } = mem;
  soundState(wram).music = mode;
  // 81:F25A: stop the song; a nonzero mode loads its samples and restarts it.
  playSongRequest(wram, port, 0);
  const modeByte = mode & BYTE_MASK;
  if (modeByte !== 0)
    playSongRequest(wram, port, loadSongSamples(mem, port, modeByte) | SONG_REPEAT);
  setSongLevel(wram, port, SONG_LEVELS);
  setVolumeTarget(wram, port, FULL_VOLUME);
}

// Start the song in the low byte of song (81:F229): stop the song; a nonzero song
// loads its samples and set 80FF minus it, then starts.
export function startSong(mem, port, song) {
  playSongRequest(mem.wram, port, 0);
  const songByte = song & BYTE_MASK;
  if (songByte !== 0) playSongRequest(mem.wram, port, loadSongSamples(mem, port, songByte));
}

// Start the audio (81:EF07): no music, the sound driver loaded and started, main volume
// 0 and the song level 20/20. m is the scene runtime (src/system/scene-runtime.mjs).
export function startAudio(m) {
  soundState(m.wram).music = NO_MUSIC;
  startSoundDriver(m.mem, m.port);
  m.audio.volume(START_VOLUME);
  m.audio.songLevel(SONG_LEVELS);
}

// 81:EF47 for lifted callers without the JSL frame: switch the music to the mode.
export function setMusicModeInPlace(h, mode) {
  setMusicMode(h.a.mem, accessorPort(h.a), mode);
}
