// Sound caller arguments, stereo camera reference and shared playback caches.
// Effects and song panning share the second argument with distinct meanings. The
// transport fields (music, cached set and voices, token, mode and pair) are the audio
// work owner (src/state/audio-work.mjs).
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { cameraState } from './camera.mjs';
import { AUDIO_WORK_FIELDS, audioWork } from './audio-work.mjs';
import { joinedWord, ownedField, ownedByte } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlots } from './scratch-slots.mjs';
// The caller arguments are object work words (direct page 0 to 7): the object in the
// kind word, the effect or song level in x, the level in y and the voices in height.
const ARGUMENTS = { object: 'kind', effect: 'x', songLevel: 'x', level: 'y', voices: 'height' };
const states = new WeakMap();
export function soundState(wram) {
  let state = states.get(wram);
  if (state) return state;
  // The audio upload source at direct page 89 to 8B: a word across the slot tail at 89
  // and the low byte of the slot word at 8A, whose high byte is the bank.
  const uploadSource = joinedWord(
      ownedField(wram, scratchSlots, 'tail89'),
      ownedByte(wram, scratchSlots, 'word8a', 0, 0),
    ),
    uploadSourceBank = ownedByte(wram, scratchSlots, 'word8a', 0, 1);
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
        Object.entries(ARGUMENTS).map(([name, field]) => [
          name,
          ownedField(wram, objectWork, field),
        ]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
