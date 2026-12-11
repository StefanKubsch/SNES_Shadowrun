// The Matrix's work bank. No room is built while the Matrix runs, so the Matrix keeps
// its map and its screen buffers in bank 7F, where a room keeps its wall map, wall
// heights and wall tiles (scene-room.mjs). Matrix code reaches the bank only here, by
// offset within the bank and by buffer name; the tile rows go to VRAM and the scroll
// table to H-DMA by their long address in the bank (presentation, phase 5). A word at
// the bank's last byte continues into the next bank, as the CPU's long reads do.
import { MATRIX_COUNT_TEXT } from './scene-room.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';

export const MATRIX_BANK = 0x7f;
// Offsets of the named buffers in the bank.
export const MATRIX_BUFFERS = Object.freeze({
  // The BG3 tile word of each character from 20 on; the gauge tiles are characters
  // 80 to 89 of this table.
  characterTiles: 0x0000,
  gaugeFull: 0x00c0,
  gaugePartial: 0x00c2,
  gaugeEmpty: 0x00d0,
  gaugeCap: 0x00d2,
  // The IC count text (named overlay in scene-room.mjs).
  countText: MATRIX_COUNT_TEXT.firstWord * 2,
  // The BG3 scroll H-DMA table: 6 lines, the message window's 44 lines, the rest.
  scrollTable: 0x0150,
  // The row the typed characters gather in before their VRAM copy.
  textRow: 0x015a,
  // The ring of map edit tiles that the VRAM copies read from.
  mapEdits: 0x019a,
  // The width in pixels of the gauge being drawn, then the two gauge rows.
  gaugeWidth: 0x01dc,
  healthGauge: 0x01de,
  memoryGauge: 0x01fa,
  // The back map, which the 16 system maps (800 bytes each) replace after its upload,
  // then one more map.
  map: 0x0216,
  extraMap: 0x8216,
});

// The long address of a bank offset, for the transfer queues.
export const matrixBankAddress = (offset) => ((MATRIX_BANK << WORD_BITS) + offset) & LONG_MASK;

const byteAt = (mem, offset) => mem.read8(matrixBankAddress(offset));
const setByteAt = (mem, offset, value) => mem.write8(matrixBankAddress(offset), value & BYTE_MASK);

export const matrixBankWord = (mem, offset) =>
  byteAt(mem, offset) | (byteAt(mem, offset + 1) << BYTE_BITS);
export function setMatrixBankWord(mem, offset, value) {
  setByteAt(mem, offset, value);
  setByteAt(mem, offset + 1, value >>> BYTE_BITS);
}
export const setMatrixBankByte = setByteAt;
