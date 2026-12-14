// Matrix text and gauge tile words, over the same bank-7F storage as room geometry.
// Background tile words keep character, palette, priority and horizontal flip
// (Book I, book1_text.pdf, PDF 205, BG SC Data (Mode 0 to 6)). The original width mailbox and ordered
// row writes stay live, including exceptional indices and neighbouring aliases.
import { MATRIX_PRESENTATION_BUFFERS } from './matrix-buffers.mjs';
import { matrixBankWord, setMatrixBankWord } from '../state/matrix-bank.mjs';
import { matrixPresentationState } from './matrix-presentation.mjs';
import { queueLayerCopy } from './matrix-transfers.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { TILE_H_FLIP, TILE_PALETTE_STEP, TILE_PRIORITY, TILE_SIZE } from '../constants/ppu.mjs';

const FIRST_CHARACTER = 0x20;
export function selectMatrixTextPalette(mem, palette) {
  matrixPresentationState(mem.wram).textPalette = palette * TILE_PALETTE_STEP;
}
export function writeMatrixTextCharacter(mem, character, offset) {
  const tile =
    matrixBankWord(
      mem,
      MATRIX_PRESENTATION_BUFFERS.characterTiles + (character - FIRST_CHARACTER) * 2,
    ) |
    TILE_PRIORITY |
    matrixPresentationState(mem.wram).textPalette;
  setMatrixBankWord(mem, MATRIX_PRESENTATION_BUFFERS.textRow + offset, tile);
}
export function queueMatrixTextRow(wram, bytes, position) {
  queueLayerCopy(wram, bytes, MATRIX_PRESENTATION_BUFFERS.textRow, 'text', position);
}
// Gauges: a row of tiles in the Matrix bank (cap, full tiles, one partial tile, empty tiles,
// mirrored cap) for a width in pixels; health is 100 pixels wide, memory 64.
const {
    gaugeWidth: GAUGE_WIDTH,
    gaugeFull: GAUGE_FULL,
    gaugePartial: GAUGE_PARTIAL,
    gaugeEmpty: GAUGE_EMPTY,
    gaugeCap: GAUGE_CAP,
  } = MATRIX_PRESENTATION_BUFFERS,
  HEALTH_GAUGE_WIDTH = 100,
  HEALTH_GAUGE_ROW = MATRIX_PRESENTATION_BUFFERS.healthGauge,
  HEALTH_GAUGE_POSITION = 0x6c1,
  MEMORY_GAUGE_WIDTH = 0x40,
  MEMORY_GAUGE_ROW = MATRIX_PRESENTATION_BUFFERS.memoryGauge,
  MEMORY_GAUGE_POSITION = 0x701,
  TILE_SHIFT = 3,
  PIXEL_MASK = TILE_SIZE - 1;

// Draw a gauge row for value pixels at the row offset in the Matrix bank and queue it for
// the text layer at word position. The row width comes from GAUGE_WIDTH.
function drawGauge(mem, wram, value, row, position) {
  const put = (offset, tile) => setMatrixBankWord(mem, row + offset, tile);
  let tiles = matrixBankWord(mem, GAUGE_WIDTH) >>> TILE_SHIFT,
    full = value >>> TILE_SHIFT,
    offset = 2;
  const partial = matrixBankWord(mem, GAUGE_PARTIAL + ((value & PIXEL_MASK) ^ PIXEL_MASK) * 2),
    cap = matrixBankWord(mem, GAUGE_CAP);
  put(0, cap);
  put(((tiles + 1) * 2) & WORD_MASK, cap | TILE_H_FLIP);
  let filled = false;
  if (full !== 0) {
    const tile = matrixBankWord(mem, GAUGE_FULL);
    do {
      put(offset, tile);
      offset = (offset + 2) & WORD_MASK;
      tiles = (tiles - 1) & WORD_MASK;
      full = (full - 1) & WORD_MASK;
    } while (full !== 0);
    filled = tiles === 0;
  }
  if (!filled) {
    put(offset, partial);
    offset = (offset + 2) & WORD_MASK;
    tiles = (tiles - 1) & WORD_MASK;
    if (tiles !== 0) {
      const tile = matrixBankWord(mem, GAUGE_EMPTY);
      do {
        put(offset, tile);
        offset = (offset + 2) & WORD_MASK;
        tiles = (tiles - 1) & WORD_MASK;
      } while (tiles !== 0);
    }
  }
  const bytes = (((matrixBankWord(mem, GAUGE_WIDTH) >>> TILE_SHIFT) + 2) * 2) & WORD_MASK;
  queueLayerCopy(wram, bytes, row, 'text', position);
}
// Health and memory use fixed layouts; the game chooses the shown pixel value.
export function drawMatrixGauge(mem, wram, gauge, value) {
  const health = gauge === 'health';
  setMatrixBankWord(mem, GAUGE_WIDTH, health ? HEALTH_GAUGE_WIDTH : MEMORY_GAUGE_WIDTH);
  drawGauge(
    mem,
    wram,
    value,
    health ? HEALTH_GAUGE_ROW : MEMORY_GAUGE_ROW,
    health ? HEALTH_GAUGE_POSITION : MEMORY_GAUGE_POSITION,
  );
}
