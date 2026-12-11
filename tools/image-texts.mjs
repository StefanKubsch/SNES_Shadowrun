// Menu text, Matrix text and font bytes of the full image for tools
// (docs/READABLE-GAME.md, step 448): the product keeps the validated records; these
// placements write their bytes and tables into the image (tools/full-cartridge.mjs).
import { romWriter } from './image-content.mjs';
import { menuTextRecords } from '../src/data/menu-texts.mjs';
import {
  LIST_COUNT,
  LIST_ENTRY,
  LIST_ENTRY_BYTES,
  MATRIX_LISTS,
  matrixTextRecords,
  MATRIX_POSITION_BITS,
} from '../src/data/matrix-texts.mjs';
import { FONT, GLYPH_BYTES, fontGlyphs } from '../src/data/font.mjs';
import { BYTE_BITS, BYTE_MASK } from '../src/constants/bits.mjs';

// Each menu text with its zero terminator at its address.
export function placeMenuTextBytes(rom, present, records) {
  const put = romWriter(rom, present, 'menu_text_layout_changed');
  for (const [at, text] of records)
    [...text]
      .map((c) => c.charCodeAt(0))
      .concat(0)
      .forEach((v, k) => put(at + k, v));
  return records;
}
export const placeMenuTexts = (rom, present, asset) =>
  placeMenuTextBytes(rom, present, menuTextRecords(asset));

// The texts, the list pointer table and each list: count byte, then long text pointers.
export function placeMatrixTextBytes(rom, present, content) {
  const put = romWriter(rom, present, 'matrix_layout_changed');
  for (const { start, codes } of content.texts) codes.forEach((v, k) => put(start + k, v));
  let at = MATRIX_LISTS + 2 * LIST_COUNT;
  content.lists.forEach((entries, n) => {
    put(MATRIX_LISTS + 2 * n, at & BYTE_MASK);
    put(MATRIX_LISTS + 2 * n + 1, (at >> BYTE_BITS) & BYTE_MASK);
    put(at, entries.length);
    entries.forEach(({ text: cursor, bankWord }, k) => {
      // The loaded entry names its text by cursor (step 484); the image holds its address.
      const entry = at + LIST_ENTRY + LIST_ENTRY_BYTES * k,
        text = content.texts[(cursor >>> MATRIX_POSITION_BITS) - 1].start & 0xffff;
      put(entry, text & BYTE_MASK);
      put(entry + 1, text >> BYTE_BITS);
      put(entry + 2, bankWord & BYTE_MASK);
    });
    at += LIST_ENTRY + LIST_ENTRY_BYTES * entries.length;
  });
  return content;
}
export const placeMatrixTexts = (rom, present, asset) =>
  placeMatrixTextBytes(rom, present, matrixTextRecords(asset));

// The glyph row bytes from 95:F2D0.
export function placeFontBytes(rom, present, glyphs) {
  const put = romWriter(rom, present, 'font_layout_changed');
  glyphs.forEach((rows, g) => rows.forEach((v, row) => put(FONT + GLYPH_BYTES * g + row, v)));
  return glyphs;
}
export const placeFont = (rom, present, sheet) => placeFontBytes(rom, present, fontGlyphs(sheet));
