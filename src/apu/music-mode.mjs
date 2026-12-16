// Music modes and sample loading. Directory and block formats: src/data/sound.mjs.
//
// A music mode starts its song, loads the samples its mode list names and sets
// the song level and volume. Samples go to the sound driver as byte pairs: a
// transfer command with the byte count, the destination address, then the
// data. Pairs wait for the driver's echo of the command token on port 0.
//
// Directories and block lists are loaded records (src/data/sound.mjs soundRecords); the
// directory pointer and playback fields are shared sound state.
import {
  DRIVER_COMMAND,
  playSongRequest,
  sendDriverCommand,
  setSongLevel,
  setVolumeTarget,
} from '../platform/audio/driver-commands.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { sendSampleByte } from './byte-pairs.mjs';
import { soundState } from '../state/sound.mjs';
import { usTitleArrangement } from './title-arrangement.mjs';
import { SOUND_DIRECTORY_TITLE } from '../constants/sound-commands.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { VmFault } from '../vm/memory.mjs';

// A sample set id with bit 15 set is loaded; bits 0-7 are the id.
const LOAD_FLAG = WORD_SIGN,
  // F25A loads the set 80FF minus the mode byte and restarts the song with 01xx.
  MODE_SET_BASE = 0x80ff,
  SONG_REPEAT = 0x0100,
  // EF47 then sets these left/right levels.
  SONG_LEVELS = 0x2020,
  VOLUME_TARGET = 0x7f7f;

// The loaded sound directory at index (from 1, as the directory pointer word holds it).
function soundDirectory(mem, index) {
  const directory = mem.gameContent?.soundDirectories?.[index - 1];
  if (!directory) throw new VmFault('sound_directory_required', index);
  return directory;
}

// The loader of one music change over the loaded directory of the sound state.
function loader(mem, port) {
  const { wram } = mem,
    state = soundState(wram),
    directory = () => soundDirectory(mem, state.directory.offset);
  // A byte towards the driver (81:F03A): the first of a pair waits, the second
  // sends both. Returns the byte the original leaves in A (the byte, or the token).
  const pair = (value) => sendSampleByte(wram, port, value);
  const pairWord = (value) => {
    pair(value & BYTE_MASK);
    pair(value >>> BYTE_BITS);
  };
  // Load the sample set id (bit 15 set, 81:F130): find it in the directory and send
  // each chunk of its block list as one transfer, raw bytes or one repeated word.
  const loadSamples = (set) => {
    if (!(set & LOAD_FLAG)) return;
    const item = directory().items.find((entry) => entry.id === (set & BYTE_MASK));
    if (!item) return;
    let destination = item.list.destination;
    for (const { bytes, fill, word } of item.list.chunks) {
      sendDriverCommand(
        wram,
        port,
        DRIVER_COMMAND.transfer,
        bytes ? bytes.length : (fill * 2) & WORD_MASK,
      );
      state.pairPending = 0;
      pairWord(destination);
      if (bytes) {
        let last;
        for (const value of bytes) {
          last = pair(value);
          // Only the low byte of the destination counts on (81:F1A8).
          destination = (destination & ~BYTE_MASK) | ((destination + 1) & BYTE_MASK);
        }
        // The original sends once more what A holds after the last pair.
        pair(last);
      } else
        for (let n = 0; n < fill; n++) {
          pairWord(word);
          destination = (destination + 2) & WORD_MASK;
        }
    }
  };
  // Store the mode byte and load every sample set its mode list names (81:F1FA).
  const loadModeSamples = (mode) => {
    state.modeByte = mode;
    for (const entry of directory().modes)
      if (entry.mode === state.modeByte) loadSamples(LOAD_FLAG | entry.item);
    return state.modeByte;
  };
  // Send a block list as one upload (81:F092): command 01 with the byte count, the
  // destination word, the raw bytes and repeated words of its chunks, then a zero byte.
  const uploadBlockList = (list) => {
    sendDriverCommand(wram, port, DRIVER_COMMAND.upload, list.total);
    state.pairPending = 0;
    pairWord(list.destination);
    for (const { bytes, fill, word } of list.chunks)
      if (bytes) for (const value of bytes) pair(value);
      else for (let n = 0; n < fill; n++) pairWord(word);
    pair(0);
  };
  return { loadModeSamples, loadSamples, uploadBlockList };
}

// Load the sound directory number (0 the game's, 3 the title's; 81:F092): the directory
// pointer 7E:008C holds its index from 1 in its original bank, and its base block list
// goes to the driver. At 60 Hz the title's list carries the US title song (title-arrangement.mjs).
export function loadSoundDirectory(mem, port, number, { sixtyHz = false } = {}) {
  const state = soundState(mem.wram),
    index = (mem.gameContent?.soundDirectories?.findIndex((d) => d.number === number) ?? -1) + 1,
    directory = soundDirectory(mem, index);
  state.directory.offset = index;
  state.directory.bank = directory.address >>> WORD_BITS;
  loader(mem, port).uploadBlockList(
    sixtyHz && number === SOUND_DIRECTORY_TITLE
      ? usTitleArrangement(directory.base)
      : directory.base,
  );
}

// Switch the music to mode (81:EF47).
export function setMusicMode(mem, port, mode) {
  const { wram } = mem;
  soundState(wram).music = mode;
  // 81:F25A: stop the song; a nonzero mode loads its samples and restarts it.
  playSongRequest(wram, port, 0);
  const modeByte = mode & BYTE_MASK;
  if (modeByte !== 0) {
    const { loadModeSamples, loadSamples } = loader(mem, port),
      loaded = loadModeSamples(modeByte);
    loadSamples((MODE_SET_BASE - loaded) & WORD_MASK);
    playSongRequest(wram, port, loaded | SONG_REPEAT);
  }
  setSongLevel(wram, port, SONG_LEVELS);
  setVolumeTarget(wram, port, VOLUME_TARGET);
}

// Load one sample set (bit 15 set; 81:F130).
export const loadSampleSet = (mem, port, set) => loader(mem, port).loadSamples(set);
// Start the song in the low byte of song (81:F229): stop the song; a nonzero song
// loads its samples and set 80FF minus it, then starts.
export function startSong(mem, port, song) {
  playSongRequest(mem.wram, port, 0);
  const songByte = song & BYTE_MASK;
  if (songByte === 0) return;
  const { loadModeSamples, loadSamples } = loader(mem, port),
    loaded = loadModeSamples(songByte);
  loadSamples((MODE_SET_BASE - loaded) & WORD_MASK);
  playSongRequest(mem.wram, port, loaded);
}

// 81:EF47 for lifted callers without the JSL frame: switch the music to the mode.
export function setMusicModeInPlace(h, mode) {
  setMusicMode(h.a.mem, accessorPort(h.a), mode);
}
