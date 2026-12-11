// Sound caller arguments, stereo camera reference and shared playback caches.
// Effects and song panning share the second argument with distinct meanings. The
// transport fields (music, cached set and voices, token, mode and pair) are the audio
// work owner (src/state/audio-work.mjs).
import { cameraState } from './camera.mjs';
import { AUDIO_WORK_FIELDS, audioWork } from './audio-work.mjs';
import { ownedField } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
// The caller arguments are object work words (direct page 0 to 7): the object in the
// kind word, the effect or song level in x, the level in y and the voices in height.
const ARGUMENTS = { object: 'kind', effect: 'x', songLevel: 'x', level: 'y', voices: 'height' };
const states = new WeakMap();
export function soundState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const directory = Object.defineProperties(
    {},
    {
      offset: ownedField(wram, audioWork, 'directoryOffset'),
      bank: ownedField(wram, audioWork, 'directoryBank'),
    },
  );
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      directory,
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
