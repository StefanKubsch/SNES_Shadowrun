import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAME_BANK, frameWord } from '../src/content/animations.mjs';
import { pictureRecordByte, pictureRecordWord } from '../src/content/pictures.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('frame words read at the cursor plus offset with each byte carried into the next bank', () => {
  assert.equal(FRAME_BANK, 0x8c);
  const { reads, mem } = recorder();
  assert.equal(frameWord(mem, 0x8cfffe, 1), 0x00ff);
  assert.deepEqual(reads, [0x8cffff, 0x8d0000]);
});

test('picture record bytes and words follow the long cursor', () => {
  const { reads, mem } = recorder();
  pictureRecordByte(mem, 0x9cffff, 0);
  pictureRecordWord(mem, 0x9cfffe, 3);
  pictureRecordWord(mem, 0xffffff, 0);
  assert.deepEqual(reads, [0x9cffff, 0x9d0001, 0x9d0002, 0xffffff, 0x000000]);
});
