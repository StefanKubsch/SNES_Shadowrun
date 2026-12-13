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
  countText: MATRIX_COUNT_TEXT.firstWord * 2,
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
