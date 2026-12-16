import test from 'node:test';
import assert from 'node:assert/strict';
import { byteProduct, wordQuotient, wordRemainder } from '../src/system/arithmetic.mjs';

// The arithmetic unit model that src/vm/memory.mjs held until 2026-12-16, frozen as the
// reference: WRMPYA and WRMPYB give their byte product; WRDIVL/H and WRDIVB give the
// quotient and remainder, a zero divisor the quotient FFFF and the dividend.
function referenceUnit() {
  let multiplicand = 0xff,
    dividend = 0xffff,
    quotient = 0,
    product = 0;
  return {
    multiply(a, b) {
      multiplicand = a & 0xff;
      product = multiplicand * (b & 0xff);
      return product;
    },
    divide(value, divisor) {
      dividend = value & 0xffff;
      divisor &= 0xff;
      if (divisor === 0) {
        quotient = 0xffff;
        product = dividend;
      } else {
        quotient = (dividend / divisor) | 0;
        product = dividend % divisor;
      }
      return { quotient, remainder: product };
    },
  };
}

test('byte products match the arithmetic unit for every pair of bytes', () => {
  const unit = referenceUnit();
  for (let a = 0; a < 0x100; a++)
    for (let b = 0; b < 0x100; b++) assert.equal(byteProduct(a, b), unit.multiply(a, b));
  // Only the low bytes count, as the original's byte writes.
  assert.equal(byteProduct(0x1203, 0x0405), 15);
});

test('word division matches the arithmetic unit, a zero divisor included', () => {
  const unit = referenceUnit();
  for (const dividend of [0, 1, 19, 20, 0x1234, 0x7fff, 0xfe01, 0xffff])
    for (let divisor = 0; divisor < 0x100; divisor++) {
      const { quotient, remainder } = unit.divide(dividend, divisor);
      assert.equal(wordQuotient(dividend, divisor), quotient, `${dividend} / ${divisor}`);
      assert.equal(wordRemainder(dividend, divisor), remainder, `${dividend} % ${divisor}`);
    }
});
