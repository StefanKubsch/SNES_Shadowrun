// Sound caller arguments, stereo camera reference and shared playback caches.
// Effects and song panning share the second argument with distinct meanings. The
// transport fields (music, cached set and voices, token, mode and pair) are the audio
// work owner (src/state/audio-work.mjs).
import { workspaceMemory, scratchWord, scratchByte } from './workspace.mjs';
import * as W from '../data/wram.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
import { cameraState } from './camera.mjs';
import { AUDIO_WORK_FIELDS, audioWork } from './audio-work.mjs';
import { stateField } from './named-fields.mjs';
const FIELDS = { object: 0, effect: 2, songLevel: 2, level: 4, voices: 6 };
const states = new WeakMap();
export function soundState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  const directory = Object.defineProperties(
    {},
    {
      offset: scratchWord(raw, W.AUDIO_DIRECTORY_POINTER),
      bank: scratchByte(wram, W.AUDIO_DIRECTORY_POINTER + 2),
    },
  );
  Object.defineProperty(directory, 'address', {
    get: () => directory.offset | (directory.bank << WORD_BITS),
  });
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      directory,
      setDirectoryByte(index, value) {
        raw.write8(W.WRAM + W.AUDIO_DIRECTORY_POINTER + index, value);
      },
      setUploadSource(value) {
        raw.write16Bank0(W.AUDIO_BLOCK_LIST_POINTER, value);
        raw.write8(W.WRAM + W.AUDIO_BLOCK_LIST_POINTER + 2, value >>> WORD_BITS);
      },
    },
    {
      ...Object.fromEntries(
        Object.keys(AUDIO_WORK_FIELDS).map((name) => [
          name,
          stateField(raw, AUDIO_WORK_FIELDS, audioWork, name),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
