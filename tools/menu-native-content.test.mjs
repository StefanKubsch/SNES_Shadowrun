import test from 'node:test';
import assert from 'node:assert/strict';
import { statusMenuTextId } from '../src/content/member-menus.mjs';
import { scriptCallContent } from '../src/content/script-calls.mjs';
import { NATIVE_POINTERS } from '../src/vm/layout.mjs';

test('status menu text ids and native targets read their tables as words', () => {
  const reads = [],
    mem = { read16: (at) => (reads.push(at), at === NATIVE_POINTERS + 2 * 0x2a ? 0xc401 : 7) };
  assert.equal(statusMenuTextId(mem, 3), 7);
  assert.equal(scriptCallContent(mem).nativeTarget(0x2a), 0x80c401);
  assert.deepEqual(reads, [0x80ed24, NATIVE_POINTERS + 0x54]);
});
