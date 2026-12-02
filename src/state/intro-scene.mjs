// Intro scene state composes shared object/title fields and the existing sound owner.
// Map/window storage stays a compatibility view for the current presentation.
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { writeStateByte } from './objects.mjs';
import { introObjectState } from './intro-objects.mjs';
import { titleState } from './title.mjs';
export const INTRO_RESOURCES = Object.freeze({
  map: W.INTRO_MAP,
  mapBytes: W.INTRO_MAP_BYTES,
  window: W.INTRO_WINDOW_HDMA,
});
const FIELDS = {
  music: W.MUSIC,
  loadedSoundSet: W.SOUND_LOADED_SET,
  soundVoices: W.SOUND_VOICE_MASK,
};
const states = new WeakMap();
export function introSceneState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    map = W.INTRO_MAP - W.WRAM,
    window = W.INTRO_WINDOW_HDMA - W.WRAM;
  state = Object.defineProperties(
    {
      objects: introObjectState(wram),
      title: titleState(wram),
      readMap: (offset) => raw.read16Bank0(map + offset),
      writeMap: (offset, value) => raw.write16Bank0(map + offset, value),
      writeWindowByte: (offset, value) => writeStateByte(wram, window + offset, value),
    },
    Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
