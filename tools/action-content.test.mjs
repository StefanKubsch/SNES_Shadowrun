import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_BANK, actionByte, actionWord, kindActionList } from '../src/content/actions.mjs';
import { ACTION_TABLE } from '../src/data/actions.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return {
    reads,
    mem: {
      read8(at) {
        reads.push(at);
        return value(at);
      },
    },
  };
};

test('kind action lists double the kind in word arithmetic and read two live bytes', () => {
  const { reads, mem } = recorder();
  // Kind 8000 doubles to zero: the first list word.
  assert.equal(
    kindActionList(mem, 0x8000),
    (ACTION_TABLE & 0xff) | (((ACTION_TABLE + 1) & 0xff) << 8),
  );
  assert.deepEqual(reads, [ACTION_TABLE, ACTION_TABLE + 1]);
  reads.length = 0;
  kindActionList(mem, 0xffff);
  assert.deepEqual(reads, [ACTION_TABLE + 0xfffe, ACTION_TABLE + 0xffff]);
});

test('action bytes carry into the next bank and read open bus as the bank byte', () => {
  const { reads, mem } = recorder();
  assert.equal(ACTION_BANK, ACTION_TABLE >>> 16);
  assert.equal(actionByte(mem, 0xffff, 2), 1);
  assert.deepEqual(reads, [((ACTION_BANK + 1) << 16) | 1]);
  reads.length = 0;
  // 8D:4400 lies in the unmapped I/O area: no read, the bank byte instead.
  assert.equal(actionByte(mem, 0xffff, 0x4401), ACTION_BANK);
  assert.deepEqual(reads, []);
  assert.equal(actionWord(mem, 0x1000, 0), 0x0100);
  assert.deepEqual(reads, [(ACTION_BANK << 16) | 0x1000, (ACTION_BANK << 16) | 0x1001]);
});
