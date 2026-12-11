// The game's unsigned division of a word by a byte, with the results the original's
// arithmetic unit gives (src/vm/memory.mjs): a zero divisor leaves the quotient FFFF
// and the dividend as the remainder.
import { WORD_MASK } from '../constants/bits.mjs';

export const wordQuotient = (dividend, divisor) =>
  divisor ? Math.floor(dividend / divisor) : WORD_MASK;
export const wordRemainder = (dividend, divisor) => (divisor ? dividend % divisor : dividend);
