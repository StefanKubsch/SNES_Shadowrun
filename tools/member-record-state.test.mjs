import test from 'node:test';
import assert from 'node:assert/strict';
import { memberRecordState } from '../src/state/member-record.mjs';

test('raw spell records capture bank before pointer and carry into the next bank', () => {
  const reads = [],
    mem = {
      wram: new Uint8Array(0x20000),
      read8(at) {
        reads.push(['byte', at]);
        return at === 0xfb ? 0x7e : 9;
      },
      read16Bank0(at) {
        reads.push(['word', at]);
        return 0xffff;
      },
    };
  const state = memberRecordState(mem);
  assert.equal(state.spellLevel(0, 1), 9);
  assert.deepEqual(reads, [
    ['byte', 0xfb],
    ['word', 0xf9],
    ['byte', 0x7f0006],
  ]);
  assert.equal(state.spellAddress(0, 1), 0x10006);
  assert.equal(memberRecordState(mem), state);
});
