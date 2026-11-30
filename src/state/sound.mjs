// Sound caller arguments, stereo camera reference and shared playback caches.
// Effects and song panning share the second argument with distinct meanings.
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { cameraState } from './camera.mjs';
import { cutsceneState } from './cutscene.mjs';
const FIELDS = { object: 0, effect: 2, songLevel: 2, level: 4, voices: 6 };
const states = new WeakMap();
export function soundState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    playback = cutsceneState(wram);
  state = Object.defineProperties(
    { camera: cameraState(wram) },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
      ),
      loadedSet: {
        get: () => playback.loadedSoundSet,
        set(value) {
          playback.loadedSoundSet = value;
        },
      },
      voiceMask: {
        get: () => playback.soundVoices,
        set(value) {
          playback.soundVoices = value;
        },
      },
    },
  );
  states.set(wram, state);
  return state;
}
