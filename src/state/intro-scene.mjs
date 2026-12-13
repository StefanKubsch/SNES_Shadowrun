// Intro scene state composes shared object/title fields and the existing sound owner.
// The intro map and window table are frontend buffers of the camera map owner.
import { ownedField } from './named-fields.mjs';
import { audioWork } from './audio-work.mjs';
import { introObjectState } from './intro-objects.mjs';
import { titleState } from './title.mjs';
const FIELDS = { music: 'music', loadedSoundSet: 'loadedSet', soundVoices: 'voiceMask' };
const states = new WeakMap();
export function introSceneState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      objects: introObjectState(wram),
      title: titleState(wram),
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([n, name]) => [n, ownedField(wram, audioWork, name)]),
    ),
  );
  states.set(wram, state);
  return state;
}
