// The game's unsigned multiplication and division, with the results of the original's
// arithmetic unit. Book I PDF 141 (2-28-2, WRMPYA to WRDIVB): a byte times a byte
// gives a word; a word divided by a byte gives a word quotient and a remainder. The
// manual leaves a zero divisor open; the quotient FFFF with the dividend as remainder
// is the result the former device model gave (src/vm/memory.mjs until 2026-12-16).
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

export const byteProduct = (a, b) => (a & BYTE_MASK) * (b & BYTE_MASK);
export const wordQuotient = (dividend, divisor) =>
  divisor ? Math.floor(dividend / divisor) : WORD_MASK;
export const wordRemainder = (dividend, divisor) => (divisor ? dividend % divisor : dividend);
