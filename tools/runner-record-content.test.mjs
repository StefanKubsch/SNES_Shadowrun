import test from 'node:test';
import assert from 'node:assert/strict';
import { findRunnerRecordIndex, runnerRecordCursor } from '../src/content/runner-records.mjs';

for (const caller of [false, true]) {
  test(`runner queries search in reverse with distinct read widths (${caller})`, () => {
    const reads = [],
      mem = {
        read8(at) {
          reads.push(['byte', at]);
          return at === 0x809718 ? 0x34 : at === 0x809719 ? 0x12 : 0;
        },
        read16(at) {
          reads.push(['word', at]);
          return 0x1234;
        },
      };
    assert.equal(findRunnerRecordIndex(mem, 0x1234, caller), 12);
    assert.deepEqual(
      reads,
      caller
        ? [['word', 0x809718]]
        : [
            ['byte', 0x809718],
            ['byte', 0x809719],
          ],
    );
  });
  test(`missing runner aliases and record offsets retain their separate carry (${caller})`, () => {
    const reads = [],
      mem = {
        read8(at) {
          reads.push(['byte', at]);
          return at === 0x819718 ? 0xff : at === 0x819719 ? 0xff : at === 0x819732 ? 0x7e : 0;
        },
        read16(at) {
          reads.push(['word', at]);
          return at === 0x819718 ? 0xffff : 0;
        },
      };
    const index = findRunnerRecordIndex(mem, 0x5678, caller);
    assert.equal(index, 0x7fff);
    reads.length = 0;
    assert.equal(runnerRecordCursor(mem, index, 5, caller), 0x7e0004);
    assert.deepEqual(
      reads,
      caller
        ? [
            ['word', 0x819718],
            ['byte', 0x819732],
          ]
        : [
            ['byte', 0x819718],
            ['byte', 0x819719],
            ['byte', 0x819732],
          ],
    );
  });
}
