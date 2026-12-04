// Sound caller arguments, stereo camera reference and shared playback caches.
// Effects and song panning share the second argument with distinct meanings. The
// transport fields (music, cached set and voices, token, mode and pair) are the audio
// work owner (src/state/audio-work.mjs).
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import * as W from '../data/wram.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { cameraState } from './camera.mjs';
import { AUDIO_WORK_FIELDS, audioWork } from './audio-work.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
const FIELDS = { object: 0, effect: 2, songLevel: 2, level: 4, voices: 6 };
const states = new WeakMap();
export function soundState(wram) {
  let state = states.get(wram);
  if (state) return state;
  // The audio upload source: a word and its bank byte.
  const uploadSource = workspaceWord(wram, W.AUDIO_BLOCK_LIST_POINTER),
    uploadSourceBank = workspaceByte(wram, W.AUDIO_BLOCK_LIST_POINTER + 2);
  const directory = Object.defineProperties(
    {},
    {
      offset: ownedField(wram, audioWork, 'directoryOffset'),
      bank: ownedField(wram, audioWork, 'directoryBank'),
    },
  );
  Object.defineProperty(directory, 'address', {
    get: () => directory.offset | (directory.bank << WORD_BITS),
  });
  const directoryBytes = [
    ownedByte(wram, audioWork, 'directoryOffset', 0, 0),
    ownedByte(wram, audioWork, 'directoryOffset', 0, 1),
    ownedField(wram, audioWork, 'directoryBank'),
  ];
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      directory,
      setDirectoryByte(index, value) {
        directoryBytes[index].set(value);
      },
      setUploadSource(value) {
        uploadSource.set(value & WORD_MASK);
        uploadSourceBank.set(value >>> WORD_BITS);
      },
    },
    {
      ...Object.fromEntries(
        Object.keys(AUDIO_WORK_FIELDS).map((name) => [name, ownedField(wram, audioWork, name)]),
      ),
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
