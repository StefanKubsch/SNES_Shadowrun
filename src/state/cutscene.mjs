// Shared cutscene motion, animation and byte workspace over existing state owners.
// Encoded buffers remain a compatibility boundary; sprites go to the front end's
// sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import {
  FRONTEND_SPRITE_SOURCE,
  frontendWorkByte,
  frontendWorkWord,
  setFrontendSpriteWord,
} from './objects.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { audioWork } from './audio-work.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
export const CUTSCENE_RESOURCES = Object.freeze({
  sourceBase: W.WRAM,
  picture: W.WRAM + W.SCENE_LAYER_HIGH,
  textMap: 0x7e4ea8,
  mapBytes: 0x800,
  creditsOffset: 0x62a8,
  characterMapOffset: 0x56a8,
  layerTable: 0x7e5ea8,
  spriteSource: FRONTEND_SPRITE_SOURCE,
});
export const CUTSCENE_SKIP_BUTTONS = W.PAD_B | W.PAD_START;
const WORDS = {
    tileSlots: OBJECT_LIST_FIELDS.freeCount,
    scene: W.DP_CUTSCENE_SCENE,
    position: W.DP_CUTSCENE_POSITION,
    scrollY: W.DP_CUTSCENE_SCROLL_Y,
    speed: W.DP_CUTSCENE_SPEED,
    speedStep: W.DP_CUTSCENE_SPEED_STEP,
    speedTarget: W.DP_CUTSCENE_SPEED_TARGET,
  },
  BYTES = {
    scrollLow: W.DP_CUTSCENE_SCROLL_Y,
    scrollHigh: W.DP_CUTSCENE_SCROLL_Y + 1,
  },
  // Scene words of the frontend work in the object owner, and their low bytes; the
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
      ...Object.fromEntries(Object.entries(WORDS).map(([n, at]) => [n, workspaceWord(wram, at)])),
      ...Object.fromEntries(Object.entries(BYTES).map(([n, at]) => [n, workspaceByte(wram, at)])),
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
