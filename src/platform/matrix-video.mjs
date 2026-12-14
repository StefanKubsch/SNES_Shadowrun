import { MATRIX_PRESENTATION_BUFFERS } from './matrix-buffers.mjs';
// The Matrix scene's video memory writes on the SNES picture: the sprite buffer into the
// OAM, the text layer (BG3 map at VRAM word 0800) cleared whole or by the row below the
// screen, and single map words (map tiles and the text cursor). Map positions are words
// in a layer's 32 x 32 map (row times 32 plus column); a map word of the Matrix map names
// a 16 x 16 tile, which the platform turns into the BG map word of its first character. The near layer is BG1
// (map at VRAM word 2000), the far layer BG2 (map at 2400) and the text layer BG3. On
// the Matrix screen the near and far layers and the sprites are on the main screen and
// the text layer is added from the sub screen.
import {
  sendFrontendSprites,
  frontendSpriteWord,
  setFrontendSpriteWord,
} from './sprite-buffer.mjs';
import { tableAt } from '../content/table-value.mjs';
import { MATRIX_SCENE } from '../state/matrix-scene.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_HIGH_TABLE_BYTES,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  OAM_Y_BYTE,
  SCREEN_MAP_BYTES,
  VMAINC_INCREMENT_AFTER_HIGH,
  DMAP_WRITE_TWICE,
  HDMA_LINE_COUNT_MASK,
  CGADSUB_BACKDROP,
  CGSWSEL_SUB_SCREEN,
  COLDATA_BLUE,
  COLDATA_GREEN,
  COLDATA_RED,
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_OBJ,
} from '../constants/ppu.mjs';
import { BYTE_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { BG3SC, BG3VOFS } from '../constants/hardware-registers.mjs';
import { matrixBankAddress, matrixBankWord, setMatrixBankByte } from '../state/matrix-bank.mjs';

// The BG3 map is cleared by DMA from the fixed word at 81:B258. The row cleared each
// frame lies 232 lines (29 rows) below the text scroll, wrapping in the map; a map row
// is 32 words.
const BG3_MAP_VRAM = 0x800,
  CLEAR_SOURCE = 0x81b258,
  NEXT_ROW_LINES = 0xe8,
  ROW_LINE_MASK = 0xf8,
  ROW_LINE_TO_VRAM_SHIFT = 2,
  ROW_WORDS = 0x20;

const LAYER_MAPS = Object.freeze({ near: 0x2000, far: 0x2400, text: BG3_MAP_VRAM }),
  MAP_TILES = 0x20,
  NEAR = 1,
  FAR = 2,
  TEXT = 3,
  MAIN_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ,
  MATRIX_LAYERS = MAIN_LAYERS | CGADSUB_BACKDROP,
  COLDATA_ALL = COLDATA_RED | COLDATA_GREEN | COLDATA_BLUE;

// The message window split (H-DMA tables, Book I PDF 87, 2-17-4; line count byte 43xA,
// PDF 152): channel 6 switches the text layer's map base (BG3SC, PDF 118, 2-27-4) per
// line from the table 81:C101; channel 5 scrolls the text layer (BG3VOFS written twice,
// PDF 120, 2-27-6) from the scroll table in bank 7F: 0 for the top 6 lines, the window's
// line for the 68 lines of the message window, 0 for the rest.
const BG3_MAP_TABLE = 0x81c101,
  SPLIT_MAP_CHANNEL = 6,
  SPLIT_SCROLL_CHANNEL = 5,
  SPLIT_TOP_LINES = 6,
  SPLIT_WINDOW_LINES = 0x44,
  SPLIT_TABLE = [SPLIT_TOP_LINES, 0, 0, SPLIT_WINDOW_LINES, 0, 0, HDMA_LINE_COUNT_MASK, 0, 0, 0],
  // The window entry's value (after its line count byte).
  SPLIT_WINDOW_SCROLL = MATRIX_PRESENTATION_BUFFERS.scrollTable + 3 + 1;

// Start the message window split.
export function startMatrixWindowSplit(mem, video) {
  video.setUpHdma(SPLIT_MAP_CHANNEL, 0, BG3SC, BG3_MAP_TABLE);
  video.setUpHdma(
    SPLIT_SCROLL_CHANNEL,
    DMAP_WRITE_TWICE,
    BG3VOFS,
    matrixBankAddress(MATRIX_PRESENTATION_BUFFERS.scrollTable),
  );
  for (let n = 0; n < SPLIT_TABLE.length; n++)
    setMatrixBankByte(mem, MATRIX_PRESENTATION_BUFFERS.scrollTable + n, SPLIT_TABLE[n]);
  video.enableHdma((1 << SPLIT_SCROLL_CHANNEL) | (1 << SPLIT_MAP_CHANNEL));
}
// The text line the message window shows from.
export function setMatrixWindowScroll(mem, line) {
  setMatrixBankByte(mem, SPLIT_WINDOW_SCROLL, line);
  setMatrixBankByte(mem, SPLIT_WINDOW_SCROLL + 1, line >>> BYTE_BITS);
}
// Show the near and far layers and the sprites.
export function showMatrixLayers(video) {
  video.setMainLayers(MAIN_LAYERS);
}
// Show the Matrix screen: the near and far layers and the sprites with the text layer
// added, at a black fixed colour.
export function showMatrixScreen(video) {
  video.setSubLayers(LAYER_BG3);
  video.setMainLayers(MATRIX_LAYERS);
  video.setColourMathLayers(MATRIX_LAYERS);
  video.setColourSelect(CGSWSEL_SUB_SCREEN);
  video.setFixedColour(COLDATA_ALL);
}
// The text layer's colours: in mode 1 the BG3 palettes take 4 colours each from CGRAM
// colour 0 (Book I, book1_text.pdf PDF 212, A-17), so colour 1 of text palette
// p is CGRAM colour 4p + 1; colour 0 is the backdrop.
const TEXT_PALETTE_COLOURS = 4,
  TEXT_COLOUR = 1,
  TEXT_BRIGHT_PALETTE = 1;
const textColour = (palette) => palette * TEXT_PALETTE_COLOURS + TEXT_COLOUR;

// A black backdrop with the text in palette 0 dim and in palette 1 bright.
export function showMatrixTextColours(video, dim, bright) {
  video.setColours(0, 0, dim);
  video.setColours(textColour(TEXT_BRIGHT_PALETTE), bright);
}
// The text colour of a blinking palette.
export function setMatrixBlinkColour(video, palette, colour) {
  video.setColours(textColour(palette), colour);
}
// Scroll the text layer down to its line and the near and far layers to their
// positions.
export function scrollMatrixLayers(video, textLine, nearX, nearY, farX, farY) {
  video.setVerticalScroll(TEXT, textLine);
  video.setScroll(NEAR, nearX, nearY);
  video.setScroll(FAR, farX, farY);
}
// The tile sheet has 8 tiles of 16 x 16 pixels per row, so tile t (bits 0-9 of a map
// word) starts at character 2 (t & 7) + 32 (t >> 3); bits 10-15 (flips, priority,
// palette) stay.
const TILE_ROW_BITS = 0x3f8,
  TILE_COLUMN_BITS = 7,
  TILE_ATTRIBUTE_BITS = 0xfc00;
export const matrixTileEntry = (value) =>
  (((((value & TILE_ROW_BITS) << 1) | (value & TILE_COLUMN_BITS)) << 1) |
    (value & TILE_ATTRIBUTE_BITS)) &
  WORD_MASK;
// The VRAM word of a word position in the map of layer ('near', 'far' or 'text'); a
// position past the map runs on in VRAM as the original's address sum did.
export const matrixLayerWord = (layer, position) => (LAYER_MAPS[layer] + position) & WORD_MASK;
// One Matrix map word (tile and attributes) on the near or far layer (layer 'near' or
// 'far') at column and row.
export function setMatrixLayerTile(video, layer, column, row, value) {
  video.setVramWord(LAYER_MAPS[layer] | (row * MAP_TILES) | column, matrixTileEntry(value));
}
// The Matrix sprite buffer into the OAM.
export function sendMatrixSprites(video, wram) {
  sendFrontendSprites(video, wram, MATRIX_SCENE.spriteSource);
}
// The whole text layer cleared.
export function clearMatrixTextMap(video) {
  video.fillVramFromWord(BG3_MAP_VRAM, CLEAR_SOURCE, SCREEN_MAP_BYTES, VMAINC_INCREMENT_AFTER_HIGH);
}
// The text row that enters below the screen at this text scroll, cleared.
export function clearMatrixTextRow(video, textScroll) {
  const row =
    ((((textScroll + NEXT_ROW_LINES) & ROW_LINE_MASK) << ROW_LINE_TO_VRAM_SHIFT) | BG3_MAP_VRAM) &
    WORD_MASK;
  video.fillVramWords(row, 0, ROW_WORDS);
}
// The shared platform sprite buffer: an unused
// entry has X FF and Y F0 (Book I PDF 198, A-3).
const OAM_HIDDEN = 0xf0ff,
  OAM_HIGH_SLOT_MASK = 3;
// Every sprite small and within the first 256 columns.
export function clearMatrixSpriteSizes(wram) {
  for (let offset = 0; offset < OAM_HIGH_TABLE_BYTES; offset += 2)
    setFrontendSpriteWord(wram, 'sizes', offset, 0);
}
// A sprite at the entry offset oam: the screen position and the picture word (character
// name and attributes); returns the next entry's offset. Three overlapping word writes
// leave X, Y and the picture word in the entry. A sprite left of the screen sets X bit 8;
// the original indexes the high table with the slot within its byte, so the bit always
// lands in the first word (tables.spriteXBits, src/data/matrix-tables.mjs).
export function setMatrixSprite(tables, wram, oam, screenX, screenY, picture) {
  setFrontendSpriteWord(wram, 'entries', oam, screenX);
  setFrontendSpriteWord(wram, 'entries', OAM_Y_BYTE + oam, screenY);
  setFrontendSpriteWord(wram, 'entries', OAM_NAME_BYTE + oam, picture);
  const next = oam + OAM_ENTRY_BYTES;
  if (screenX & WORD_SIGN) {
    const slotInByte = ((next >>> 2) - 1) & OAM_HIGH_SLOT_MASK,
      bit = tableAt(tables.spriteXBits, slotInByte);
    setFrontendSpriteWord(wram, 'sizes', 0, bit | frontendSpriteWord(wram, 'sizes', 0));
  }
  return next;
}
// Hide the entries from oam on; an offset off the entry grid runs on to the word wrap as
// the original loop does.
export function hideMatrixSprites(wram, oam) {
  do {
    setFrontendSpriteWord(wram, 'entries', oam, OAM_HIDDEN);
    oam = (oam + OAM_ENTRY_BYTES) & WORD_MASK;
  } while (oam !== OAM_LOW_TABLE_BYTES);
}
// One BG map word of the text layer at word position (the text cursor).
export function setMatrixTextTile(video, position, entry) {
  video.setVramWord(matrixLayerWord('text', position), entry);
}

// The gameplay tile identifier of a stored Matrix map word.
const MAP_TILE_MASK = 0x3ff;
export const matrixTileId = (value) => value & MAP_TILE_MASK;
export const matrixMapTile = (mem, offset) => matrixTileId(matrixBankWord(mem, offset));
