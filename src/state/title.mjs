// Prologue and title animation state, with shared original workspace aliases.
// Packed fonts, maps, palette and sprite sources remain presentation bridges.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE } from './objects.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { frontendBufferByte, setFrontendBufferByte } from './camera-maps.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
export const TITLE_RESOURCES = Object.freeze({
  sourceBase: W.WRAM,
  menuFont: W.MENU_FONT_TILES,
  prologueFont: W.PROLOGUE_FONT_TILES,
  prologueText: W.PROLOGUE_TEXT,
  prologueMap: W.PROLOGUE_TILEMAP,
  prologueMapBytes: W.PROLOGUE_TILEMAP_BYTES,
  palette: W.TITLE_PALETTE,
  spriteSource: FRONTEND_SPRITE_SOURCE,
});
const FIELDS = {
  prologueDelay: W.DP_PROLOGUE_DELAY,
  prologueRead: W.DP_PROLOGUE_READ,
  prologueScroll: W.DP_PROLOGUE_SCROLL,
  position: W.DP_TITLE_POSITION,
  speed: W.DP_TITLE_SPEED,
  speedTarget: W.DP_TITLE_SPEED_TARGET,
  upload: W.DP_TITLE_UPLOAD,
  tileSlots: OBJECT_LIST_FIELDS.freeCount,
};
const states = new WeakMap();
export function titleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      // The window table's first entry shrinks by one line down to 1; the second and
      // third entries both take the second's count plus one.
      narrowWindow() {
        const byte = (offset) => frontendBufferByte(wram, 'introWindow', offset),
          setByte = (offset, value) => setFrontendBufferByte(wram, 'introWindow', offset, value),
          second = W.INTRO_WINDOW_ENTRY_BYTES,
          third = 2 * W.INTRO_WINDOW_ENTRY_BYTES;
        if (byte(0) === 1) return;
        setByte(0, (byte(0) - 1) & BYTE_MASK);
        const grown = (byte(second) + 1) & BYTE_MASK;
        setByte(third, grown);
        setByte(second, grown);
      },
      clearPrologueMap() {
        for (let offset = 0; offset < W.PROLOGUE_TILEMAP_BYTES; offset++)
          setFrontendBufferByte(wram, 'prologueMap', offset, 0);
      },
    },
    {
      ...Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(wram, at)])),
      held: ownedField(wram, frontendState, 'padHeld'),
    },
  );
  states.set(wram, state);
  return state;
}
