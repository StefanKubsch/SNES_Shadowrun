// Intro/title object lists share their existing owners and adjacent-slot aliases.
// Sprite output remains a byte/word compatibility view until presentation migrates.
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { readStateByte, writeStateByte, fillStateBytes } from './objects.mjs';
import { OAM_HIGH_TABLE_BYTES } from '../constants/ppu.mjs';
export const INTRO_SPRITE_SOURCE = W.WRAM + W.OAM_SHADOW;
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
      writeSpriteWord: (offset, value) => raw.write16Bank0(W.OAM_SHADOW + offset, value),
      writeSpriteByte: (offset, value) => writeStateByte(wram, W.OAM_SHADOW + offset, value),
      readSizeByte: (offset) => readStateByte(wram, W.OAM_SHADOW_HIGH + offset),
      writeSizeByte: (offset, value) => writeStateByte(wram, W.OAM_SHADOW_HIGH + offset, value),
      clearSizes: () =>
        fillStateBytes(wram, 0, W.OAM_SHADOW_HIGH, W.OAM_SHADOW_HIGH + OAM_HIGH_TABLE_BYTES),
    },
    Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
