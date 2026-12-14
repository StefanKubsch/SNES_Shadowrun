// Menu tile words: priority and palette 1; disabled text removes palette 1,
// highlighting swaps palettes 1 and 2. Book I PDF 205, A-10 (tile word fields).
import { menuBuffer, START_MENU_RESOURCES } from './start-menu-buffers.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { TILE_PALETTE_STEP, TILE_PRIORITY } from '../constants/ppu.mjs';
import { MENU_TEXTS, menuTextByte, menuTextTranslation } from '../content/frontend.mjs';
import { beginFrontendMenu, languageMenuArrowShift } from '../data/language.mjs';
import { startMenuState } from '../state/start-menu.mjs';

const FONT_FIRST_CODE = 0x20,
  MENU_ARROW_CODE = 0x23,
  MENU_TEXT_ATTRIBUTES = TILE_PRIORITY | TILE_PALETTE_STEP,
  MENU_HIGHLIGHT_TOGGLE = TILE_PALETTE_STEP * 3;
// Menu rows are every second map row from tile row 16. The arrow is at
// column 8, the label at column 10 and the copyright at row 26, column 2.
const MENU_FIRST_ROW = 0x400,
  MENU_ROW_STEP = 0x80,
  MENU_ROW_TILES = 0x20,
  MENU_ARROW_COLUMN = 0x10,
  MENU_TEXT_COLUMN = 0x14;
const MENU_COPYRIGHT_OFFSET = 0x684;
export const menuRow = (row) => MENU_FIRST_ROW + MENU_TEXT_COLUMN + row * MENU_ROW_STEP;

// The cursor's swapped low bit carries into the row offset.
function cursorRow(cursor) {
  const swapped = ((cursor << BYTE_BITS) | (cursor >>> BYTE_BITS)) & WORD_MASK;
  return (swapped >>> 1) + MENU_FIRST_ROW + (swapped & 1);
}
export const menuArrowOffset = (cursor) => (cursorRow(cursor) + MENU_ARROW_COLUMN) & WORD_MASK;

export const MENU_DISABLED_XOR = TILE_PALETTE_STEP;
const glyphOffset = (character) => ((character - FONT_FIRST_CODE) << 1) & WORD_MASK;
export function menuCharacterTile(mem, character, xor) {
  return (menuBuffer(mem, 'font').word(glyphOffset(character)) | MENU_TEXT_ATTRIBUTES) ^ xor;
}
export function setMenuTile(mem, offset, tile) {
  menuBuffer(mem, 'map').setWord(offset, tile);
}
export function writeMenuCharacter(mem, offset, character, xor) {
  setMenuTile(mem, offset, menuCharacterTile(mem, character, xor));
}

// Each character is read after the previous tile write. The attribute word is
// sampled once for the entire label.
export function drawMenuText(mem, offset, text) {
  const xor = startMenuState(mem).textXor,
    translated = menuTextTranslation(mem, text),
    font = menuBuffer(mem, 'font'),
    map = menuBuffer(mem, 'map');
  if (translated) offset = (offset + translated.shift) & WORD_MASK;
  for (let i = 0; ; i++) {
    const character = translated
      ? (translated.codes[i] ?? 0) & BYTE_MASK
      : menuTextByte(mem, text, i);
    if (character === 0) return;
    map.setWord(offset, (font.word(glyphOffset(character)) | MENU_TEXT_ATTRIBUTES) ^ xor);
    offset = (offset + 2) & WORD_MASK;
  }
}

// The arrow uses the same live one-character argument as the original menu.
export function drawMenuArrow(mem, bank, visible) {
  const state = startMenuState(mem);
  state.text = visible ? MENU_ARROW_CODE : FONT_FIRST_CODE;
  const offset = (menuArrowOffset(state.cursor) + languageMenuArrowShift(mem)) & WORD_MASK;
  drawMenuText(mem, offset, (bank << WORD_BITS) | START_MENU_RESOURCES.textArgument);
}

export function clearMenuTilemap(mem) {
  const state = startMenuState(mem);
  beginFrontendMenu(mem);
  clearMenuMap(mem);
  state.textXor = 0;
  drawMenuText(mem, MENU_COPYRIGHT_OFFSET, MENU_TEXTS.copyright);
  state.enableRows();
}

export function clearMenuMap(mem) {
  const map = menuBuffer(mem, 'map');
  for (let at = START_MENU_RESOURCES.mapBytes - 2; at >= 0; at -= 2)
    map.setWord(at, MENU_TEXT_ATTRIBUTES);
}
export function toggleMenuRowHighlight(mem, cursor) {
  const map = menuBuffer(mem, 'map');
  let at = cursorRow(cursor) & WORD_MASK;
  for (let column = 0; column < MENU_ROW_TILES; column++, at = (at + 2) & WORD_MASK)
    map.setWord(at, map.word(at) ^ MENU_HIGHLIGHT_TOGGLE);
}

export function toggleMenuHighlight(mem) {
  toggleMenuRowHighlight(mem, startMenuState(mem).cursor);
}
