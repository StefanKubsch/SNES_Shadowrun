import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsceneSceneList } from '../src/content/cutscenes.mjs';
import { introWindowByte } from '../src/platform/intro-window.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('cutscene scene lists are words in bank 81 indexed by the doubled scene', () => {
  const { reads, mem } = recorder();
  assert.equal(cutsceneSceneList(mem, 3), 0x819493);
  assert.deepEqual(reads, [0x81f493, 0x81f494]);
});

test('the intro window table is read byte by byte from its place', () => {
  const { reads, mem } = recorder();
  introWindowByte(mem, 13);
  assert.deepEqual(reads, [0x81d694]);
});
