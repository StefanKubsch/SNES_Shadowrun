// Live Matrix content in bank 81: the message list of each system (a count byte, then
// three bytes per text: address word and bank), the "FOUND X IC!" template, and the
// encoded text words at a published text cursor. Places and the word-wise text
// encoding remain phase 4 content; each word's second byte carries into the next bank.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

const MESSAGE_LISTS = 0x81c515,
  IC_TEXT_TEMPLATE = 0x81c60d;

const word = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// The bank of the message lists, the greeting and the IC template.
export const MATRIX_TEXT_BANK = MESSAGE_LISTS & ~WORD_MASK;

// The offset of a system's message list (the system's messages index doubled).
export const matrixMessageList = (mem, messages) => word(mem, MESSAGE_LISTS + (messages << 1));
// A word of the message list at list + offset in bank 81.
export const matrixMessageWord = (mem, list, offset) => word(mem, MATRIX_TEXT_BANK + list + offset);
// A word of the IC count text template.
export const matrixIcTemplateWord = (mem, offset) => word(mem, IC_TEXT_TEMPLATE + offset);
// The encoded text word at the long text cursor address.
export const matrixTextWord = (mem, address) => word(mem, address);
