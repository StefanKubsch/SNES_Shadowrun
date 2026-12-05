import test from 'node:test';
import assert from 'node:assert/strict';
import { pointListWord } from '../src/content/room-lists.mjs';
import { textSourceWord } from '../src/content/font.mjs';
import { actionHeader, actionWord } from '../src/content/actions.mjs';
import { runnerRecordAt } from '../src/content/runner-records.mjs';

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('point list words use the waypoint arithmetic without a long wrap of the list', () => {
  const { reads, mem } = recorder();
  pointListWord(mem, 0xffff00, 2, 'height');
  // 2 * 6 = 12, height at 17 (0x11): FFFF11, FFFF12.
  assert.deepEqual(reads, [0xffff11, 0xffff12]);
  reads.length = 0;
  pointListWord(mem, 0x8c1000, 0x2000, 'x');
  assert.deepEqual(reads, [0x8cd000, 0x8cd001]);
});

test('text source words read high byte first with the second byte carried', () => {
  const { reads, mem } = recorder();
  assert.equal(textSourceWord(mem, 0x9dffff), 0xff00);
  assert.deepEqual(reads, [0x9dffff, 0x9e0000]);
});

test('action shapes and runner record bytes read at their published cursors', () => {
  const { reads, mem } = recorder();
  actionWord(mem, 0xffff, 0, false);
  actionHeader(mem, 0xfffe, false).box[0];
  runnerRecordAt(mem, 0x8e1234);
  assert.deepEqual(reads, [0x8cffff, 0x8d0000, 0x8d0001, 0x8e1234]);
});
