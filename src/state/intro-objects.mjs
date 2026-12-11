// Intro/title object lists and events are frontend work words of the object owner.
// Sprite output goes to the front end's sprite buffer in the object owner.
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { FRONTEND_SPRITE_SOURCE, frontendWorkWord } from './objects.mjs';
import {
  clearFrontendSpriteSizes,
  frontendSpriteByte,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from '../platform/sprite-buffer.mjs';
export const INTRO_SPRITE_SOURCE = FRONTEND_SPRITE_SOURCE;
const FIELDS = { nearEvent: 'introNearEvent', farEvent: 'introFarEvent', frame: 'frameCounter' };
const states = new WeakMap();
export function introObjectState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const list = (layout) => {
    const slots = new Map();
    return {
      slot(index) {
        let slot = slots.get(index);
        if (!slot) {
          slot = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(layout).map(([n, name]) => [n, frontendWorkWord(wram, name, index)]),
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
      near: list({ animation: 'introNearAnimations', x: 'introNearX', y: 'introNearY' }),
      far: list({ animation: 'introFarAnimations', x: 'introFarX', y: 'introFarY' }),
      writeSpriteWord: (offset, value) => setFrontendSpriteWord(wram, 'entries', offset, value),
      writeSpriteByte: (offset, value) => setFrontendSpriteByte(wram, 'entries', offset, value),
      readSizeByte: (offset) => frontendSpriteByte(wram, 'sizes', offset),
      writeSizeByte: (offset, value) => setFrontendSpriteByte(wram, 'sizes', offset, value),
      clearSizes: () => clearFrontendSpriteSizes(wram),
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([n, name]) => [n, frontendWorkWord(wram, name)]),
      ),
      held: ownedField(wram, frontendState, 'padHeld'),
    },
  );
  states.set(wram, state);
  return state;
}
