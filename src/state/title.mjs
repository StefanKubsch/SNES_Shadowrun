// Prologue and title animation state, with shared original workspace aliases.
// Packed fonts, maps, palette and sprite sources remain presentation bridges.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE } from './objects.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { frontendPhaseWords } from './frontend-phase.mjs';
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
const states = new WeakMap();
export function titleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const prologue = frontendPhaseWords(wram, 'prologue');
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
      prologueRead: prologue.read,
      prologueDelay: prologue.delay,
      prologueScroll: prologue.scroll,
      ...frontendPhaseWords(wram, 'title'),
      tileSlots: workspaceWord(wram, OBJECT_LIST_FIELDS.freeCount),
      held: ownedField(wram, frontendState, 'padHeld'),
    },
  );
  states.set(wram, state);
  return state;
}
