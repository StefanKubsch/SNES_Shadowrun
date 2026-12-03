// Intro scene state composes shared object/title fields and the existing sound owner.
// The intro map and window table are frontend buffers of the camera map owner.
import * as W from '../data/wram.mjs';
import { ownedField } from './named-fields.mjs';
import { audioWork } from './audio-work.mjs';
import {
  frontendBufferWord,
  setFrontendBufferWord,
  setFrontendBufferByte,
} from './camera-maps.mjs';
import { introObjectState } from './intro-objects.mjs';
import { titleState } from './title.mjs';
export const INTRO_RESOURCES = Object.freeze({
  map: W.INTRO_MAP,
  mapBytes: W.INTRO_MAP_BYTES,
  window: W.INTRO_WINDOW_HDMA,
});
const FIELDS = { music: 'music', loadedSoundSet: 'loadedSet', soundVoices: 'voiceMask' };
const states = new WeakMap();
export function introSceneState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      objects: introObjectState(wram),
      title: titleState(wram),
      readMap: (offset) => frontendBufferWord(wram, 'introMap', offset),
      writeMap: (offset, value) => setFrontendBufferWord(wram, 'introMap', offset, value),
      writeWindowByte: (offset, value) => setFrontendBufferByte(wram, 'introWindow', offset, value),
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([n, name]) => [n, ownedField(wram, audioWork, name)]),
    ),
  );
  states.set(wram, state);
  return state;
}
