import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptCallContent } from '../src/content/script-calls.mjs';
import {
  createTask,
  finishCall,
  CALL_NATIVE,
  CALL_SCRIPT,
  nativeArgumentWords,
} from '../src/script/tasks.mjs';
import { nativeTarget } from '../src/script/natives.mjs';
import * as V from '../src/vm/layout.mjs';

test('call counts and native targets remain live with their original access widths', () => {
  let argumentBytes = 3,
    pointer = 0x1234;
  const accesses = [],
    mem = {
      read8(at) {
        accesses.push(['byte', at]);
        return at === V.SCRIPT_ARGUMENT_BYTES ? argumentBytes : 7;
      },
      read16(at) {
        accesses.push(['word', at]);
        return pointer;
      },
    };
  const source = scriptCallContent(mem);
  assert.equal(source, scriptCallContent(mem));
  assert.equal(createTask(mem, 0, [1]).args[0], 1);
  argumentBytes = 4;
  assert.throws(() => createTask(mem, 0, [1]), { reason: 'script_argument_count' });
  assert.equal(nativeArgumentWords(mem, 2), 7);
  assert.equal(nativeTarget(mem, 1), 0x801234);
  pointer = 0xabcd;
  assert.equal(nativeTarget(mem, 1), 0x80abcd);
  assert.deepEqual(accesses, [
    ['byte', V.SCRIPT_ARGUMENT_BYTES],
    ['byte', V.SCRIPT_ARGUMENT_BYTES],
    ['byte', V.NATIVE_ARGUMENT_COUNTS + 2],
    ['word', V.NATIVE_POINTERS + 2],
    ['word', V.NATIVE_POINTERS + 2],
  ]);
});

for (const kind of [CALL_NATIVE, CALL_SCRIPT])
  test(`return metadata is read after clearing the pending call (${kind})`, () => {
    let returnBytes = 0;
    const task = { script: 3, call: null, input: 0x1234 },
      pending = () => {
        task.call = {
          get kind() {
            assert.notEqual(task.call, null);
            return kind;
          },
          id: 2,
        };
      },
      mem = {
        read8(at) {
          assert.equal(task.call, null);
          assert.equal(
            at,
            (kind === CALL_NATIVE ? V.NATIVE_RETURN_BYTES : V.SCRIPT_RETURN_BYTES) + 2,
          );
          if (returnBytes === -1) throw new Error('metadata');
          return returnBytes;
        },
      };
    pending();
    finishCall(mem, task, null);
    assert.equal(task.input, 0x1234);
    returnBytes = 0x80;
    pending();
    finishCall(mem, task, 0x5678);
    assert.equal(task.input, 0x5678);
    pending();
    assert.throws(() => finishCall(mem, task, null), { reason: 'script_result_undefined' });
    assert.equal(task.call, null);
    returnBytes = -1;
    pending();
    assert.throws(() => finishCall(mem, task, 0), /metadata/);
    assert.equal(task.call, null);
  });

test('compatibility script lookup reads bank before pointer, wraps code and stops at first match', () => {
  let pointer = 0,
    banks = [],
    pointers = [];
  const mem = {
    read8(at) {
      banks.push(at);
      pointer = 0xfffe;
      return 0xff;
    },
    read16(at) {
      pointers.push(at);
      return pointer;
    },
  };
  const source = scriptCallContent(mem);
  assert.equal(source.scriptForCode(0, 3), 0);
  assert.deepEqual(banks, [V.SCRIPT_BANKS]);
  assert.deepEqual(pointers, [V.SCRIPT_POINTERS]);
  banks = [];
  pointers = [];
  assert.equal(source.scriptForCode(1, 3), null);
  assert.deepEqual(banks, [V.SCRIPT_BANKS, V.SCRIPT_BANKS + 1, V.SCRIPT_BANKS + 2]);
  assert.deepEqual(pointers, [V.SCRIPT_POINTERS, V.SCRIPT_POINTERS + 2, V.SCRIPT_POINTERS + 4]);
});
