import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATRIX_TEXT_BANK,
  matrixIcTemplateWord,
  matrixMessageList,
  matrixMessageWord,
  matrixTextWord,
} from '../src/content/matrix.mjs';

const recorder = () => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), at & 0xff) } };
};

test('matrix message lists, the IC template and text words read their original places', () => {
  const { reads, mem } = recorder();
  assert.equal(MATRIX_TEXT_BANK, 0x810000);
  matrixMessageList(mem, 3);
  matrixMessageWord(mem, 0xffff, 1);
  matrixIcTemplateWord(mem, 2);
  matrixTextWord(mem, 0x81ffff);
  assert.deepEqual(
    reads,
    [0x81c51b, 0x81c51c, 0x820000, 0x820001, 0x81c60f, 0x81c610, 0x81ffff, 0x820000],
  );
});
