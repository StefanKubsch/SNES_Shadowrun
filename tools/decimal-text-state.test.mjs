import test from 'node:test';
import assert from 'node:assert/strict';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { decimalNumber } from '../src/game/decimal-number.mjs';
import { decimalTextState } from '../src/state/decimal-text.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';

function fixture(detached) {
  const side = textWindowSide();
  if (detached) detachWindowsText(side.mem.wram);
  return { ...side, state: decimalTextState(side.mem.wram) };
}
function convert(h, events, state) {
  const sequence = decimalNumber(h, events);
  sequence.next().value();
  sequence.return();
  const bytes = [];
  for (let i = 0; state.text.readTextByte(i); i++) bytes.push(state.text.readTextByte(i));
  return String.fromCharCode(...bytes);
}
for (const detached of [false, true]) {
  test(`decimal text retains grouping, final remainder and terminators (${detached})`, () => {
    const { state, h, events } = fixture(detached);
    for (const [value, expected] of [
      [0, '0'],
      [9, '9'],
      [10, '10'],
      [999, '999'],
      [1000, '1,000'],
      [1000000, '1,000,000'],
      [1000000000, '1,000,000,000'],
      [0xffffffff, '4,294,967,295'],
    ]) {
      state.low = value & 0xffff;
      state.high = value >>> 16;
      assert.equal(convert(h, events, state), expected + '\r');
      assert.equal(state.low, value % 10);
      assert.equal(state.high, 0);
      assert.equal(state.remainderLow, ((value % 10) - 10) & 0xffff);
      assert.equal(state.digitOffset, expected.length - 1);
      assert.equal(state.text.readTextByte(expected.length + 1), 0);
    }
  });
  test(`decimal conversion rereads high input after a power lookup (${detached})`, () => {
    const { mem, state, h, events } = fixture(detached);
    state.low = 5;
    state.high = 0;
    const read = mem.read16.bind(mem),
      reads = [];
    mem.read16 = (at) => {
      reads.push(at);
      if (at === 0x80fe45 && reads.length === 1) state.high = 1;
      return read(at);
    };
    assert.equal(convert(h, events, state), '65,541\r');
    assert.deepEqual(reads.slice(0, 2), [0x80fe45, 0x80fe47]);
    assert.equal(state.low, 1);
    assert.equal(state.high, 0);
  });
}
