// Start-menu choice, animation clocks, disabled rows and random sequence state.
// Word arguments, low-byte frame increments and actual bus random accesses stay distinct.
import * as W from '../data/wram.mjs';
import { workspaceMemory, scratchWord, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import {
  FRONTEND_SPRITE_SOURCE,
  fillStateBytes,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from './objects.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
export const START_MENU_RESOURCES = Object.freeze({
  font: W.MENU_FONT_TILES,
  map: W.MENU_TILEMAP,
  mapBytes: W.MENU_TILEMAP_BYTES,
  palette: W.TITLE_PALETTE,
  paletteBytes: W.TITLE_PALETTE_BYTES,
  stripes: W.TITLE_STRIPE_SOURCES,
  spriteSource: FRONTEND_SPRITE_SOURCE,
  textArgument: W.DP_MENU_TEXT,
});
export const START_MENU_RULES = Object.freeze({
  buttonB: W.PAD_B,
  down: W.PAD_DOWN,
  select: W.PAD_SELECT,
  start: W.PAD_START,
  up: W.PAD_UP,
  controlA: W.SETTINGS_CONTROL_TYPE_A,
  musicEvent: W.SETTINGS_MUSIC_EVENT,
  musicFull: W.SETTINGS_MUSIC_FULL,
  musicMask: W.SETTINGS_MUSIC_MASK,
  stereoOn: W.SETTINGS_STEREO_ON,
});
const FIELDS = {
  choice: W.DP_MENU_CHOICE,
  cursor: W.DP_MENU_CURSOR,
  text: W.DP_MENU_TEXT,
  textXor: W.DP_MENU_TEXT_XOR,
  timeout: W.DP_MENU_TIMEOUT,
  frameCounter: W.FRONTEND_FRAME_COUNTER,
  held: W.PAD_HELD,
  pressed: W.PAD_PRESSED,
  titleColour: 0x0e,
  titleBaseColour: 0x1e,
};
const states = new WeakMap();
export function startMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const { wram } = mem,
    raw = workspaceMemory(wram),
    frames = new Map();
  const longField = (at) => ({
    enumerable: true,
    get: () => mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS),
    set: (value) => {
      mem.write8(at & LONG_MASK, value & BYTE_MASK);
      mem.write8((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
    },
  });
  state = Object.defineProperties(
    {
      frame(offset) {
        let value = frames.get(offset);
        if (!value) {
          value = Object.defineProperties(
            {},
            { value: scratchWord(raw, W.TITLE_ANIMATION_FRAMES + offset) },
          );
          frames.set(offset, value);
        }
        return value;
      },
      disabled: (offset) => raw.read16Bank0(W.MENU_ROW_DISABLED + offset),
      setDisabled: (offset, value) => raw.write16Bank0(W.MENU_ROW_DISABLED + offset, value),
      enableRows: () =>
        fillStateBytes(
          wram,
          0,
          W.MENU_ROW_DISABLED,
          W.MENU_ROW_DISABLED + W.MENU_ROW_DISABLED_BYTES,
        ),
      writeSpriteByte: (offset, value) => setFrontendSpriteByte(wram, 'entries', offset, value),
      setSpriteSizes: (value) => setFrontendSpriteWord(wram, 'sizes', 0, value),
    },
    {
      ...Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(wram, at)])),
      frameByte: scratchByte(wram, W.FRONTEND_FRAME_COUNTER),
      randomLow: longField(W.FRONTEND_RANDOM),
      randomHigh: longField(W.FRONTEND_RANDOM_HIGH),
    },
  );
  states.set(mem, state);
  return state;
}
