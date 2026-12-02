// Prologue and title animation state, with shared original workspace aliases.
// Packed fonts, maps, palette and sprite sources remain presentation bridges.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { readStateByte, writeStateByte, fillStateBytes } from './objects.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
export const TITLE_RESOURCES = Object.freeze({
  sourceBase: W.WRAM,
  menuFont: W.MENU_FONT_TILES,
  prologueFont: W.PROLOGUE_FONT_TILES,
  prologueText: W.PROLOGUE_TEXT,
  prologueMap: W.PROLOGUE_TILEMAP,
  prologueMapBytes: W.PROLOGUE_TILEMAP_BYTES,
  palette: W.TITLE_PALETTE,
  spriteSource: W.WRAM + W.OAM_SHADOW,
});
const FIELDS = {
  prologueDelay: W.DP_PROLOGUE_DELAY,
  prologueRead: W.DP_PROLOGUE_READ,
  prologueScroll: W.DP_PROLOGUE_SCROLL,
  position: W.DP_TITLE_POSITION,
  speed: W.DP_TITLE_SPEED,
  speedTarget: W.DP_TITLE_SPEED_TARGET,
  upload: W.DP_TITLE_UPLOAD,
  held: W.PAD_HELD,
  tileSlots: OBJECT_LIST_FIELDS.freeCount,
};
const states = new WeakMap();
export function titleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      narrowWindow() {
        const first = W.INTRO_WINDOW_HDMA - W.WRAM,
          second = first + W.INTRO_WINDOW_ENTRY_BYTES;
        if (readStateByte(wram, first) === 1) return;
        writeStateByte(wram, first, (readStateByte(wram, first) - 1) & BYTE_MASK);
        writeStateByte(
          wram,
          second,
          writeStateByte(
            wram,
            second + W.INTRO_WINDOW_ENTRY_BYTES,
            (readStateByte(wram, second) + 1) & BYTE_MASK,
          ),
        );
      },
      clearPrologueMap() {
        const start = W.PROLOGUE_TILEMAP - W.WRAM;
        fillStateBytes(wram, 0, start, start + W.PROLOGUE_TILEMAP_BYTES);
      },
    },
    Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, workspaceWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
