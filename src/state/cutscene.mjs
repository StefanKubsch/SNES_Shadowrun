// Shared cutscene motion, animation and byte workspace over existing state owners.
// Encoded buffers remain a compatibility boundary; sprites go to the front end's
// sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { FRONTEND_SPRITE_SOURCE, setFrontendSpriteWord } from './objects.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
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
    loadedSoundSet: W.SOUND_LOADED_SET,
    soundVoices: W.SOUND_VOICE_MASK,
    music: W.MUSIC,
    tileSlots: OBJECT_LIST_FIELDS.freeCount,
    scene: W.DP_CUTSCENE_SCENE,
    position: W.DP_CUTSCENE_POSITION,
    scrollY: W.DP_CUTSCENE_SCROLL_Y,
    speed: W.DP_CUTSCENE_SPEED,
    speedStep: W.DP_CUTSCENE_SPEED_STEP,
    speedTarget: W.DP_CUTSCENE_SPEED_TARGET,
    argument: W.SCENE_ARGUMENT,
    argumentMoved: W.SCENE_ARGUMENT_MOVED,
    animationStep: W.SCENE_ANIMATION_STEP,
    counter: W.SCENE_COUNTER,
    held: W.PAD_HELD,
    random: W.RANDOM_STATE,
  },
  BYTES = {
    brightness: W.SCENE_BRIGHTNESS,
    brightnessTarget: W.SCENE_BRIGHTNESS_TARGET,
    scrollLow: W.DP_CUTSCENE_SCROLL_Y,
    scrollHigh: W.DP_CUTSCENE_SCROLL_Y + 1,
    argumentByte: W.SCENE_ARGUMENT,
    animationByte: W.SCENE_ANIMATION_STEP,
    counterByte: W.SCENE_COUNTER,
  };
const states = new WeakMap();
export function cutsceneState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeSprite: (offset, value) => setFrontendSpriteWord(wram, 'entries', offset, value),
      writeSizes: (value) => setFrontendSpriteWord(wram, 'sizes', 0, value),
    },
    {
      ...Object.fromEntries(Object.entries(WORDS).map(([n, at]) => [n, workspaceWord(raw, at)])),
      ...Object.fromEntries(Object.entries(BYTES).map(([n, at]) => [n, scratchByte(wram, at)])),
    },
  );
  states.set(wram, state);
  return state;
}
