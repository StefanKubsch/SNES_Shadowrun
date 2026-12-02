// Live frontend content: the start menu texts of bank 81 (src/data/menu-texts.mjs,
// 00 ends a text), and the title's packed streams and scene lists. The places remain
// phase 4 content references.
import { WORD_MASK } from '../constants/bits.mjs';

export const MENU_TEXTS = Object.freeze({
  copyright: 0x81d582,
  startNewGame: 0x81e3b2,
  startSavedGame: 0x81e3c1,
  options: 0x81e3d2,
  resumeGame1: 0x81e425,
  resumeGame2: 0x81e433,
  exit: 0x81e441,
  stereophonic: 0x81e4a1,
  monophonic: 0x81e4ae,
  controlTypeA: 0x81e4b9,
  controlTypeB: 0x81e4c8,
  optionsExit: 0x81e4d7,
  musicFull: 0x81e4dc,
  musicEvent: 0x81e4ec,
  musicOff: 0x81e4fd,
});

// The byte i of the menu text at the long address text; the offset wraps in its bank.
export const menuTextByte = (mem, text, i) =>
  mem.read8((text & ~WORD_MASK) | ((text + i) & WORD_MASK));

// The prologue font, text and scene list; the title's pan and scroll lists; the menu font.
export const PROLOGUE_FONT_STREAM = 0x81f803,
  PROLOGUE_TEXT_STREAM = 0x81f5ce,
  PROLOGUE_SCENE_LIST = 0x81f768,
  TITLE_PAN_LIST = 0x81f6df,
  TITLE_SCROLL_LIST = 0x81f6e5,
  MENU_FONT_STREAM = 0x84daf2;
