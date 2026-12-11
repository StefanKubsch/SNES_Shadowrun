// Shared cutscene motion, animation and byte workspace over existing state owners.
// Encoded buffers remain a compatibility boundary; sprites go to the front end's
// sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE, frontendWorkByte, frontendWorkWord } from './objects.mjs';
import { setFrontendSpriteWord } from '../platform/sprite-buffer.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { audioWork } from './audio-work.mjs';
import { objectWork } from './object-work.mjs';
import { frontendPhaseWords, frontendPhaseByte } from './frontend-phase.mjs';
import { namedBuffers } from './named-buffers.mjs';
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
// The scene buffers in bank 7E by name: the picture map (whose start is also the
// line scroll H-DMA table of channel 6), the text map, the TM H-DMA table and the
// unpacked credits text and character map. Cutscene code reads and writes them only
// here, by offset in a buffer; the H-DMA and VRAM transfers take a buffer's long
// address (presentation, phase 5). An offset may run on past its buffer, as the
// original's indexed reads do.
const SCENE_BUFFERS = Object.freeze({
  picture: CUTSCENE_RESOURCES.picture,
  lineScroll: CUTSCENE_RESOURCES.picture,
  textMap: CUTSCENE_RESOURCES.textMap,
  layerTable: CUTSCENE_RESOURCES.layerTable,
  credits: CUTSCENE_RESOURCES.sourceBase + CUTSCENE_RESOURCES.creditsOffset,
  characterMap: CUTSCENE_RESOURCES.sourceBase + CUTSCENE_RESOURCES.characterMapOffset,
});
const sceneBuffers = namedBuffers(SCENE_BUFFERS);
export const cutsceneBuffer = sceneBuffers.buffer,
  cutsceneBufferAddress = sceneBuffers.address;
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
