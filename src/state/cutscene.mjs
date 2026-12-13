// Cutscene motion, animation and credits content over live state owners.
// Encoded picture and program buffers are platform views over shared geometry.
import * as W from '../data/wram.mjs';
import { frontendWorkByte, frontendWorkWord } from './objects.mjs';
import { setFrontendSpriteWord } from '../platform/sprite-buffer.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { audioWork } from './audio-work.mjs';
import { objectWork } from './object-work.mjs';
import { frontendPhaseWords, frontendPhaseByte } from './frontend-phase.mjs';
import { namedBuffers } from './named-buffers.mjs';
export const CUTSCENE_RESOURCES = Object.freeze({ sourceBase: W.WRAM, creditsOffset: 0x62a8 });
// Credits are content; their word's second byte retains the original long carry.
const credits = namedBuffers({
  credits: CUTSCENE_RESOURCES.sourceBase + CUTSCENE_RESOURCES.creditsOffset,
});
export const cutsceneCredits = (mem) => credits.buffer(mem, 'credits');
export const CUTSCENE_SKIP_BUTTONS = W.PAD_B | W.PAD_START;
const // Scene words of the frontend work in the object owner, and their low bytes; the
  // brightness target and brightness are the frame counter's two bytes.
  SCENE_WORDS = {
    argument: 'sceneArgument',
    argumentMoved: 'sceneArgumentMoved',
    animationStep: 'sceneAnimationStep',
    counter: 'sceneCounter',
  },
  SCENE_BYTES = {
    argumentByte: ['sceneArgument', 0],
    animationByte: ['sceneAnimationStep', 0],
    counterByte: ['sceneCounter', 0],
    brightnessTarget: ['frameCounter', 0],
    brightness: ['frameCounter', 1],
  };
const states = new WeakMap();
export function cutsceneState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      writeSprite: (offset, value) => setFrontendSpriteWord(wram, 'entries', offset, value),
      writeSizes: (value) => setFrontendSpriteWord(wram, 'sizes', 0, value),
    },
    {
      tileSlots: ownedField(wram, objectWork, 'freeCount'),
      ...frontendPhaseWords(wram, 'cutscene'),
      scrollLow: frontendPhaseByte(wram, 'cutscene', 'scrollY', 0),
      scrollHigh: frontendPhaseByte(wram, 'cutscene', 'scrollY', 1),
      ...Object.fromEntries(
        Object.entries(SCENE_WORDS).map(([n, name]) => [n, frontendWorkWord(wram, name)]),
      ),
      ...Object.fromEntries(
        Object.entries(SCENE_BYTES).map(([n, [name, byte]]) => [
          n,
          frontendWorkByte(wram, name, byte),
        ]),
      ),
      held: ownedField(wram, frontendState, 'padHeld'),
      random: ownedField(wram, frontendState, 'randomState'),
      music: ownedField(wram, audioWork, 'music'),
      loadedSoundSet: ownedField(wram, audioWork, 'loadedSet'),
      soundVoices: ownedField(wram, audioWork, 'voiceMask'),
    },
  );
  states.set(wram, state);
  return state;
}
