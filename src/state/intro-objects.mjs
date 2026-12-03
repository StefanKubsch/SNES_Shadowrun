// Intro/title object lists share their existing owners and adjacent-slot aliases.
// Sprite output goes to the front end's sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import {
  FRONTEND_SPRITE_SOURCE,
  clearFrontendSpriteSizes,
  frontendSpriteByte,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from './objects.mjs';
export const INTRO_SPRITE_SOURCE = FRONTEND_SPRITE_SOURCE;
const FIELDS = {
  nearEvent: W.INTRO_NEAR_EVENT,
  farEvent: W.INTRO_FAR_EVENT,
  frame: W.FRONTEND_FRAME_COUNTER,
  held: W.PAD_HELD,
};
const states = new WeakMap();
export function introObjectState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  const list = (layout) => {
    const slots = new Map();
    return {
      slot(index) {
        let slot = slots.get(index);
        if (!slot) {
          slot = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(layout).map(([n, base]) => [n, workspaceWord(raw, base + index * 2)]),
            ),
          );
          slots.set(index, slot);
        }
        return slot;
      },
    };
  };
  state = Object.defineProperties(
    {
      near: list({ animation: W.INTRO_NEAR_ANIMATIONS, x: W.INTRO_NEAR_X, y: W.INTRO_NEAR_Y }),
      far: list({ animation: W.INTRO_FAR_ANIMATIONS, x: W.INTRO_FAR_X, y: W.INTRO_FAR_Y }),
      writeSpriteWord: (offset, value) => setFrontendSpriteWord(wram, 'entries', offset, value),
      writeSpriteByte: (offset, value) => setFrontendSpriteByte(wram, 'entries', offset, value),
      readSizeByte: (offset) => frontendSpriteByte(wram, 'sizes', offset),
      writeSizeByte: (offset, value) => setFrontendSpriteByte(wram, 'sizes', offset, value),
      clearSizes: () => clearFrontendSpriteSizes(wram),
    },
    Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
