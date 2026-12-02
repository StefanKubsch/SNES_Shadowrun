import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptCallState } from '../src/state/script-calls.mjs';
import {
  leafArgument,
  setLeafWord,
  setLeafResult,
  finishLeaf,
} from '../src/system/native-leaf-support.mjs';
import { appendScriptFrom, appendSelectedScriptFrom } from '../src/script/task-api.mjs';
import { ScriptNatives } from '../src/script/natives.mjs';
import { detachFrontend, FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import * as V from '../src/vm/layout.mjs';
import { readStateByte } from '../src/state/objects.mjs';

test('leaf words use shared bytes while caller collections and result use full bus words', () => {
  const wram = new Uint8Array(0x20000),
    accesses = [];
  wram.set([0x11, 0x22, 0x33, 0x44]);
  const mem = {
    wram,
    read16(at) {
      accesses.push(at);
      return at === 0x7e0000 ? 0xabcd : 0xef01;
    },
  };
  const a = { mem },
    state = scriptCallState(mem);
  assert.equal(leafArgument(a, 0), 0x2211);
  assert.equal(leafArgument(a, 1), 0x3322);
  assert.deepEqual(state.arguments(2), [0xabcd, 0xef01]);
  assert.equal(state.result, 0xabcd);
  setLeafResult(a, -2);
  assert.equal(finishLeaf(a), 0xfffe);
  assert.equal(wram[2], 0x33);
  assert.deepEqual(accesses, [0x7e0000, 0x7e0002, 0x7e0000]);
  mem.wram = new Uint8Array(0x20000);
  mem.wram.set([0x78, 0x56]);
  assert.equal(leafArgument(a, 0), 0x5678);
});

test('leaf argument aliases retain independent frontend ownership and adjacent bytes', () => {
  const wram = new Uint8Array(0x20000).fill(0xa5),
    mem = { wram },
    table = detachFrontend(wram);
  setLeafWord({ mem }, FRONTEND_FIELDS.brightness.base, 0x12345);
  assert.equal(table.brightness[0], 0x2345);
  assert.equal(leafArgument({ mem }, FRONTEND_FIELDS.brightness.base), 0x2345);
  assert.equal(wram[FRONTEND_FIELDS.brightness.base], 0xa5);
});

test('task arguments capture the count then read each live bus word', () => {
  let second = 0,
    reads = 0;
  const mem = {
    read8() {
      second = 0x4567;
      return 4;
    },
    read16(at) {
      reads++;
      if (at === 0x7e0000) {
        second++;
        return 0x1234;
      }
      assert.equal(at, 0x7e0002);
      return second;
    },
  };
  assert.deepEqual(scriptCallState(mem).forScript(0), [0x1234, 0x4568]);
  assert.equal(reads, 2);
});

for (const failure of ['provider', 'method', 'count', 'word', 'append', null])
  test(`caller task append retains resolution order and failure state (${failure})`, () => {
    const steps = [],
      error = new Error('injected failure'),
      mem = {
        read8() {
          steps.push('count');
          if (failure === 'count') throw error;
          return 4;
        },
        read16(at) {
          steps.push(at);
          if (failure === 'word') throw error;
          return at === 0x7e0000 ? 0x1234 : 0x5678;
        },
      },
      tasks = {
        get append() {
          steps.push('method');
          if (failure === 'method') throw error;
          return function (script, args) {
            steps.push('append');
            assert.equal(this, tasks);
            assert.equal(script, 7);
            assert.deepEqual(args, [0x1234, 0x5678]);
            if (failure === 'append') throw error;
            return 6;
          };
        },
      },
      a = {
        get tasks() {
          steps.push('provider');
          if (failure === 'provider') throw error;
          return tasks;
        },
        get mem() {
          return assert.fail('an explicit argument source must be retained');
        },
      };
    if (failure)
      assert.throws(
        () => appendScriptFrom(a, 7, scriptCallState(mem)),
        (caught) => caught === error,
      );
    else assert.equal(appendScriptFrom(a, 7, scriptCallState(mem)), 6);
    const expected = ['provider', 'provider', 'method', 'count', 0x7e0000, 0x7e0002, 'append'];
    const stop = failure === 'word' ? 0x7e0000 : failure;
    assert.deepEqual(steps, failure ? expected.slice(0, expected.indexOf(stop) + 1) : expected);
  });

test('selected script append keeps both selection reads after method resolution', () => {
  const steps = [];
  let script = 3;
  const selection = {
      get script() {
        steps.push(script);
        return script++;
      },
    },
    mem = {
      read8(at) {
        steps.push('signature');
        assert.equal(at, V.SCRIPT_ARGUMENT_BYTES + 4);
        return 2;
      },
      read16() {
        return 0x1234;
      },
    },
    a = {
      tasks: {
        get append() {
          steps.push('method');
          return (id, args) => {
            assert.equal(id, 3);
            assert.deepEqual(args, [0x1234]);
            return 8;
          };
        },
      },
    };
  assert.equal(appendSelectedScriptFrom(a, selection, scriptCallState(mem)), 8);
  assert.deepEqual(steps, ['method', 3, 4, 'signature']);
});

for (const failure of ['target', 'argument', 'native', null])
  test(`native publication retains its order and partial state (${failure})`, () => {
    const writes = [],
      mem = {
        wram: new Uint8Array(0x20000),
        read16(at) {
          if (at === 0x82d7b8) {
            if (failure === 'target') throw new Error('target');
            assert.equal(writes.length, 0);
            return 0x1234;
          }
          assert.equal(at, 0x7e0000);
          return 0x9876;
        },
        write16(at, value) {
          if (at === 0x7e0002 && failure === 'argument') throw new Error('argument');
          writes.push([at, value]);
        },
      };
    const natives = new ScriptNatives(mem, {
      admitted: [0x801234],
      implementation: () => (a) => {
        if (failure === 'native') throw new Error('native');
        setLeafResult(a, 0x5678);
      },
    });
    if (failure) assert.throws(() => natives.call(0, [0x12345, -2], {}), new RegExp(failure));
    else {
      assert.equal(natives.call(0, [0x12345, -2], {}), 0x9876);
      assert.equal(finishLeaf(natives.leaf), 0x5678);
    }
    assert.deepEqual(
      writes,
      failure === 'target'
        ? []
        : failure === 'argument'
          ? [[0x7e0000, 0x12345]]
          : [
              [0x7e0000, 0x12345],
              [0x7e0002, -2],
            ],
    );
    assert.equal(natives.calls, failure === 'target' || failure === 'argument' ? 0 : 1);
    assert.equal(natives.depth, 0);
  });

test('native argument views follow resident owners, split words and replaced stores', () => {
  const first = new Uint8Array(0x20000),
    second = new Uint8Array(0x20000),
    mem = { wram: first };
  const caller = scriptCallState(mem);
  caller.setArgument(0, 0xabcd);
  caller.setArgument(2, 0x1234);
  assert.equal(caller.argument(1), 0x34ab);
  const owned = detachObjectWork(first);
  detachScratchSlots(first);
  caller.setArgument(1, 0x5566);
  assert.equal(owned.kind[0], 0x66cd);
  assert.equal(owned.x[0], 0x1255);
  assert.equal(first[0], 0);
  caller.setArgument(0x16, 0x9876);
  assert.equal(owned.slotChange[0], 0x98);
  assert.equal(caller.argument(0x16), 0x9876);
  // The word at the bank edge keeps both bytes, without wrapping low.
  caller.setArgument(0xffff, 0x2468);
  assert.equal(readStateByte(first, 0xffff), 0x68);
  assert.equal(readStateByte(first, 0x10000), 0x24);
  mem.wram = second;
  caller.setArgument(0, 0x1357);
  detachObjectWork(second);
  caller.setArgument(0, 0x369c);
  assert.equal(objectWork(second).kind[0], 0x369c);
  assert.equal(second[0], 0);
  mem.wram = first;
  assert.equal(caller.argument(0), 0x66cd);
  assert.equal(caller.argument(0x16), 0x9876);
});

test('task signature callbacks cannot replace the already resolved collection method', () => {
  const reads = [];
  let caller;
  const mem = {
    read8() {
      caller.arguments = () => {
        throw new Error('replacement collection');
      };
      return 2;
    },
    read16(at) {
      reads.push(at);
      return 0x1234;
    },
  };
  caller = scriptCallState(mem);
  assert.deepEqual(scriptCallState(mem).forScript(0), [0x1234]);
  assert.deepEqual(reads, [0x7e0000]);
  assert.throws(() => scriptCallState(mem).forScript(0), /replacement collection/);
});
