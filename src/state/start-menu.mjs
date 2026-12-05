// Start-menu choice, animation clocks, disabled rows and random sequence state.
// Word arguments and low-byte frame increments stay distinct; the random sequence
// words lie in the scene owner's wall map. The four title animation frames use the
// object table while the title has no objects: the last frame count word and the
// first three picture change words, named as one list across those fields.
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { continuedWord } from './continued-fields.mjs';
import { scratchSlotField, lowPageWord } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { namedBuffers } from './named-buffers.mjs';
import {
  FRONTEND_SPRITE_SOURCE,
  OBJECT_SCHEMA,
  objectTable,
  enableMenuRows,
  frontendWorkByte,
  frontendWorkWord,
  menuRowDisabled,
  setMenuRowDisabled,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from './objects.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { startMenuRandomWord } from './scene-room.mjs';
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
// The menu's buffers by name (state/named-buffers.mjs): the unpacked menu font, the
// menu tilemap, the title palette with its gradient (colours 8 to 15) and fade
// colours (from colour 16), and the ten title stripe sources.
const MENU_GRADIENT_OFFSET = 0x10,
  MENU_FADE_OFFSET = 0x20;
const menuBuffers = namedBuffers({
  font: START_MENU_RESOURCES.font,
  map: START_MENU_RESOURCES.map,
  palette: START_MENU_RESOURCES.palette,
  titleGradient: START_MENU_RESOURCES.palette + MENU_GRADIENT_OFFSET,
  titleFade: START_MENU_RESOURCES.palette + MENU_FADE_OFFSET,
  stripes: START_MENU_RESOURCES.stripes,
});
export const menuBuffer = menuBuffers.buffer;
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
// The menu's words in the low direct page: the cursor is the scratch slot at 0E, the
// others are low page words across slot and object work bytes (scratch-slots.mjs).
const FIELDS = {
  choice: W.DP_MENU_CHOICE,
  cursor: W.DP_MENU_CURSOR,
  text: W.DP_MENU_TEXT,
  textXor: W.DP_MENU_TEXT_XOR,
  timeout: W.DP_MENU_TIMEOUT,
};
const LOW_PAGE_FIELDS = ['choice', 'text', 'textXor', 'timeout'];
// The title colour words of the menu, an owner of the menu's own (service-words.mjs).
const titleColourWords = serviceWords({ titleColour: 0x0e, titleBaseColour: 0x1e });
const TITLE_FRAME_SEGMENTS = Object.freeze([
    [objectTable, OBJECT_SCHEMA, 'frameCount'],
    [objectTable, OBJECT_SCHEMA, 'pictureChange'],
  ]),
  TITLE_FRAMES_START = W.TITLE_ANIMATION_FRAMES - STATE_LAYOUT.objects.frameCount;
const states = new WeakMap();
export function startMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const { wram } = mem,
    frames = new Map();
  state = Object.defineProperties(
    {
      frame(offset) {
        let value = frames.get(offset);
        if (!value) {
          value = Object.defineProperties(
            {},
            { value: continuedWord(wram, TITLE_FRAME_SEGMENTS, TITLE_FRAMES_START + offset) },
          );
          frames.set(offset, value);
        }
        return value;
      },
      disabled: (offset) => menuRowDisabled(wram, offset),
      setDisabled: (offset, value) => setMenuRowDisabled(wram, offset, value),
      enableRows: () => enableMenuRows(wram),
      writeSpriteByte: (offset, value) => setFrontendSpriteByte(wram, 'entries', offset, value),
      setSpriteSizes: (value) => setFrontendSpriteWord(wram, 'sizes', 0, value),
    },
    {
      cursor: scratchSlotField(wram, FIELDS.cursor),
      ...Object.fromEntries(LOW_PAGE_FIELDS.map((n) => [n, lowPageWord(wram, FIELDS[n])])),
      ...titleColourWords(wram),
      frameCounter: frontendWorkWord(wram, 'frameCounter'),
      frameByte: frontendWorkByte(wram, 'frameCounter', 0),
      held: ownedField(wram, frontendState, 'padHeld'),
      pressed: ownedField(wram, frontendState, 'padPressed'),
      randomLow: startMenuRandomWord(wram, 'low'),
      randomHigh: startMenuRandomWord(wram, 'high'),
    },
  );
  states.set(mem, state);
  return state;
}
