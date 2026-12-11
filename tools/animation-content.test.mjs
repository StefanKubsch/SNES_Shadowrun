import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FRAME_BANK,
  animationPicture,
  firstAnimationFrame,
  animationDirection,
} from '../src/content/animations.mjs';
import { pictureRecordByte, pictureRecordWord } from '../src/content/pictures.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('exceptional frame words read at the bank 8C cursor plus offset with each byte carried into the next bank', () => {
  assert.equal(FRAME_BANK, 0x8c);
  const { reads, mem } = recorder();
  assert.equal(animationPicture(mem, 0xfffe, 1), 0x00ff);
  assert.deepEqual(reads, [0x8cffff, 0x8d0000]);
});

test('picture record bytes and words follow the long cursor', () => {
  const { reads, mem } = recorder();
  pictureRecordByte(mem, 0x9cffff, 0);
  pictureRecordWord(mem, 0x9cfffe, 3);
  pictureRecordWord(mem, 0xffffff, 0);
  assert.deepEqual(reads, [0x9cffff, 0x9d0001, 0x9d0002, 0xffffff, 0x000000]);
});

test('exceptional first-frame reads retain both bytes while turning reads one byte', () => {
  const { reads, mem } = recorder();
  assert.equal(firstAnimationFrame(mem, 0xfffe, 1), 255);
  assert.deepEqual(reads, [0x8cffff, 0x8d0000]);
  reads.length = 0;
  assert.equal(animationDirection(mem, 0xfffe, 1), 255);
  assert.deepEqual(reads, [0x8cffff]);
});
