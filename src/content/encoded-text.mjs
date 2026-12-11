// The encoded text reader for a text id that starts no loaded text (docs/READABLE-GAME.md,
// phase 4 text-content): FE69 then decodes whatever bits lie at the id's address in bank
// 9D or 9E with the loaded code tree's image. Loaded texts and installed port texts take the
// decoded pairs instead (src/content/texts.mjs).
import { textDecodingState } from '../state/text-decoding.mjs';
import { TEXT_TREE } from '../data/texts.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// Bank 9D in the bank byte with FF below it; a negative number adds one (bank 9E).
const SOURCE_BANK_SEED = 0x9dff,
  CHARACTER_PAIR = 0x7f7f,
  REFILL_BITS = 0x0f,
  BRANCH_BYTES = 2;

// A code tree word at a byte index: a branch index, or a leaf with bit 15.
const treeWord = (mem, index) =>
  mem.read8(TEXT_TREE + index) | (mem.read8(TEXT_TREE + index + 1) << BYTE_BITS);

// The bit reader (81:AF04): the next bit, refilling the buffer with the next source
// word, high byte first (the second byte carries into the next bank).
function readBit(mem, state) {
  state.bitsRemaining = (state.bitsRemaining - 1) & WORD_MASK;
  if (state.bitsRemaining & WORD_SIGN) {
    state.bitsRemaining = REFILL_BITS;
    const at = state.sourcePointer | (state.sourceBank << WORD_BITS);
    state.bitBuffer = (mem.read8(at) << BYTE_BITS) | mem.read8((at + 1) & LONG_MASK);
    state.sourcePointer += BRANCH_BYTES;
  }
  const buffer = state.bitBuffer;
  state.bitBuffer = buffer << 1;
  return buffer >>> (WORD_BITS - 1);
}

// Decode the encoded pairs at the id's source, one at a time, until visit returns true.
export function eachEncodedPair(mem, id, visit) {
  const state = textDecodingState(mem.wram);
  state.sourceBankWord = SOURCE_BANK_SEED + (id & WORD_SIGN ? 1 : 0);
  state.sourcePointer = id | WORD_SIGN;
  state.bitsRemaining = 0;
  for (;;) {
    let node = 0;
    do node = treeWord(mem, (node + (readBit(mem, state) ? BRANCH_BYTES : 0)) & WORD_MASK);
    while (!(node & WORD_SIGN));
    if (visit(node & CHARACTER_PAIR)) return;
  }
}
