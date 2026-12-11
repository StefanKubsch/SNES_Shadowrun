import test from 'node:test';
import assert from 'node:assert/strict';
import { wordQuotient, wordRemainder } from '../src/system/word-division.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { RDDIVL, RDMPYL, WRDIVB, WRDIVL } from '../src/constants/hardware-registers.mjs';

// The plain division gives what the arithmetic unit of src/vm/memory.mjs gives, a zero
// divisor included.
test('word division matches the arithmetic unit', () => {
  const unit = new VmMemory(new Map(), undefined, null),
    read = (at) => unit.read8(at) | (unit.read8(at + 1) << 8);
  for (const dividend of [0, 1, 19, 20, 0x1234, 0x7fff, 0xffff])
    for (const divisor of [0, 1, 2, 10, 20, 0x7f, 0xff]) {
      unit.write8(WRDIVL, dividend & 0xff);
      unit.write8(WRDIVL + 1, dividend >>> 8);
      unit.write8(WRDIVB, divisor);
      assert.equal(wordQuotient(dividend, divisor), read(RDDIVL), `${dividend} / ${divisor}`);
      assert.equal(wordRemainder(dividend, divisor), read(RDMPYL), `${dividend} % ${divisor}`);
    }
});
