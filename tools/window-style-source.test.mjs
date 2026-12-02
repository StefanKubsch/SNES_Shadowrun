import test from 'node:test';
import assert from 'node:assert/strict';
import { windowStyleColours, windowStyleSource } from '../src/platform/window-styles.mjs';
import { colourRampLevel } from '../src/platform/colour-ramp.mjs';

const recorder = () => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), at & 0xff) } };
};

test('window style entries read lazily with the bank byte first and the bank carry', () => {
  const { reads, mem } = recorder();
  // Style 1 starts at 80:FFB0; its colour fields cross into bank 81.
  const style = windowStyleSource(mem, 1);
  assert.deepEqual(reads, []);
  assert.equal(style.tiles, (0xb2 << 16) | 0xb1b0);
  assert.deepEqual(reads, [0x80ffb2, 0x80ffb0, 0x80ffb1]);
  reads.length = 0;
  assert.equal(style.colourBank, 0xb5);
  assert.equal(style.colourOffset, 0xb4b3);
  assert.deepEqual(reads, [0x80ffb5, 0x80ffb3, 0x80ffb4]);
  // Style 5556 wraps its word index: 5556 * 3 = 10002.
  reads.length = 0;
  void windowStyleSource(mem, 0x5556).colourBank;
  assert.deepEqual(reads, [0x80ffad + 2 + 5]);
});

test('window style colours wrap within their bank and return the end offset', () => {
  const { reads, mem } = recorder();
  const { colours, end } = windowStyleColours(mem, 0x9c, 0xfffd);
  assert.deepEqual(colours, [0xfd, 0xfe, 0xff, 0, 1, 2]);
  assert.equal(end, 3);
  assert.deepEqual(reads, [0x9cfffd, 0x9cfffe, 0x9cffff, 0x9c0000, 0x9c0001, 0x9c0002]);
  reads.length = 0;
  assert.equal(colourRampLevel(mem, 0x1ff), (0x80d3d1 + 0x1ff) & 0xff);
  assert.deepEqual(reads, [0x80d3d1 + 0x1ff]);
});
