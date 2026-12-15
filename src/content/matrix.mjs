// Live Matrix content: the message lists of each system and the text codes, both from
// the loaded Matrix texts (gameContent.matrixContent, src/data/matrix-texts.mjs). A text
// cursor is a long address; one in a loaded text reads its codes, one elsewhere (the
// IC count text in WRAM) reads memory. A word's second byte may lie in the next text.
// The published cursor (direct page 34 to 36) holds a loaded text's index from 1 above a
// 10-bit position, in the text's bank, as do the queue entries; others keep their address.
import { MATRIX_LISTS, MATRIX_POSITION_BITS as POSITION_BITS } from '../data/matrix-texts.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import {
  BANK_MASK,
  BYTE_BITS,
  BYTE_MASK,
  LONG_MASK,
  WORD_BITS,
  WORD_MASK,
} from '../constants/bits.mjs';

const IC_TEXT_TEMPLATE = 0x81c60d,
  MESSAGE_ENTRY_BYTES = 3,
  MESSAGE_BANK_OFFSET = 2;
const byte = (mem, at) => {
  const text = mem.gameContent?.matrixContent?.texts.findLast((row) => row.start <= at),
    offset = text ? at - text.start : -1;
  return offset >= 0 && offset < text.codes.length ? text.codes[offset] : mem.read8(at);
};
const word = (mem, at) =>
  byte(mem, at & LONG_MASK) | (byte(mem, (at + 1) & LONG_MASK) << BYTE_BITS);

const POSITION_MASK = (1 << POSITION_BITS) - 1;
// Bits above the bank (a message list's next byte in a queued bank word) are ignored.
export function matrixTextCursor(mem, long) {
  const texts = mem.gameContent?.matrixContent?.texts ?? [],
    index = texts.findLastIndex((row) => row.start <= (long & LONG_MASK)),
    offset = (long & LONG_MASK) - texts[index]?.start;
  return offset <= texts[index]?.codes.length
    ? ((index + 1) << POSITION_BITS) | offset
    : long & WORD_MASK;
}
// The loaded text a published cursor names in its bank, or null.
function cursorText(mem, long) {
  const cursor = long & WORD_MASK,
    text = mem.gameContent?.matrixContent?.texts[(cursor >>> POSITION_BITS) - 1];
  return cursor < LOROM_OFFSET && text && (text.start & BANK_MASK) === (long & BANK_MASK)
    ? text
    : null;
}
export function matrixTextAddress(mem, long) {
  const text = cursorText(mem, long);
  return text ? text.start + (long & POSITION_MASK) : long;
}
// The code at a published cursor: from a loaded text's codes, else (the IC count text) from
// its address. The original keeps the low byte of a word; the high byte after the last text
// (MATRIX_END) is absent from the product (2026-12-15).
export function matrixCursorCode(mem, long) {
  const text = cursorText(mem, long),
    at = long & POSITION_MASK;
  return text && at < text.codes.length ? text.codes[at] : byte(mem, matrixTextAddress(mem, long));
}
// The cursor one code on: within a loaded text its position steps.
export function matrixNextCursor(mem, long) {
  const text = cursorText(mem, long);
  return text && (long & POSITION_MASK) + 1 < text.codes.length
    ? (long + 1) & WORD_MASK
    : matrixTextCursor(mem, matrixTextAddress(mem, long) + 1);
}
// A word of the IC count text template.
export const matrixIcTemplateWord = (mem, offset) => word(mem, IC_TEXT_TEMPLATE + offset);

// The queue entries of a system's message list, each a text cursor and its bank word. An
// index past the lists, or an empty list, reads the words there as the original does (a
// count of 0 runs 65536 times) and names each text address by its cursor.
export function* matrixMessages(mem, messages) {
  const list = mem.gameContent?.matrixContent?.lists[messages];
  if (list?.length) return yield* list;
  const raw = (at) => mem.read8(at) | (mem.read8(at + 1) << BYTE_BITS),
    start = (MATRIX_LISTS & BANK_MASK) | raw(MATRIX_LISTS + (messages << 1));
  let count = raw(start) & BYTE_MASK,
    offset = 1;
  do {
    const text = raw(start + offset),
      bankWord = raw(start + offset + MESSAGE_BANK_OFFSET);
    yield { text: matrixTextCursor(mem, ((bankWord & BYTE_MASK) << WORD_BITS) | text), bankWord };
    offset += MESSAGE_ENTRY_BYTES;
    count = (count - 1) & WORD_MASK;
  } while (count !== 0);
}
