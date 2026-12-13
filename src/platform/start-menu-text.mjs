// Menu tile words: priority and palette 1; disabled text removes palette 1,
// highlighting swaps palettes 1 and 2. Book I PDF 205, A-10 (tile word fields).
import { menuBuffer, START_MENU_RESOURCES } from './start-menu-buffers.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { TILE_PALETTE_STEP, TILE_PRIORITY } from '../constants/ppu.mjs';
const FONT_FIRST_CODE = 0x20,
  MENU_TEXT_ATTRIBUTES = TILE_PRIORITY | TILE_PALETTE_STEP,
  MENU_HIGHLIGHT_TOGGLE = TILE_PALETTE_STEP * 3;
export const MENU_DISABLED_XOR = TILE_PALETTE_STEP;
export function menuCharacterTile(mem, character, xor) {
  const glyph = (((character - FONT_FIRST_CODE) & WORD_MASK) << 1) & WORD_MASK;
  return (menuBuffer(mem, 'font').word(glyph) | MENU_TEXT_ATTRIBUTES) ^ xor;
}
export function setMenuTile(mem, offset, tile) {
  menuBuffer(mem, 'map').setWord(offset, tile);
}
export function writeMenuCharacter(mem, offset, character, xor) {
  setMenuTile(mem, offset, menuCharacterTile(mem, character, xor));
}
export function clearMenuMap(mem) {
  for (let at = START_MENU_RESOURCES.mapBytes - 2; at >= 0; at -= 2)
    setMenuTile(mem, at, MENU_TEXT_ATTRIBUTES);
}
export function toggleMenuRowPalette(mem, offset) {
  setMenuTile(mem, offset, menuBuffer(mem, 'map').word(offset) ^ MENU_HIGHLIGHT_TOGGLE);
}
