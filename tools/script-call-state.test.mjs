import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptCallState } from '../src/state/script-calls.mjs';

// Six object work arguments and two scratch arguments.
const SCRIPT_CALL_ARGUMENTS = 8;
import { leafArgument, setLeafResult, finishLeaf } from '../src/system/native-leaf-support.mjs';
import { appendScriptFrom, appendSelectedScriptFrom } from '../src/script/task-api.mjs';
import { ScriptNatives } from '../src/script/natives.mjs';
import * as V from '../src/vm/layout.mjs';
import { readStateByte } from '../src/state/objects.mjs';

test('leaf words, caller collections and result use the argument words by position', () => {
  const wram = new Uint8Array(0x20000);
  wram.set([0x11, 0x22, 0x33, 0x44]);
  const mem = { wram };
  const a = { mem },
    state = scriptCallState(mem);
  assert.equal(leafArgument(a, 0), 0x2211);
  assert.equal(leafArgument(a, 1), 0x4433);
  assert.deepEqual(state.arguments(2), [0x2211, 0x4433]);
  assert.equal(state.result, 0x2211);
  setLeafResult(a, -2);
  assert.equal(finishLeaf(a), 0xfffe);
  assert.equal(wram[2], 0x33);
  mem.wram = new Uint8Array(0x20000);
  mem.wram.set([0x78, 0x56]);
  assert.equal(leafArgument(a, 0), 0x5678);
});

test('the seventh and eighth arguments are the scratch slot words at 0C and 0E', () => {
  const wram = new Uint8Array(0x20000),
    mem = { wram },
    state = scriptCallState(mem);
  state.publish([1, 2, 3, 4, 5, 6, 0x1234, 0x5678]);
  const slots = detachScratchSlots(wram),
    work = detachObjectWork(wram);
  assert.equal(slots.word0c[0], 0x1234);
  assert.equal(slots.run0e[0], 0x5678);
  assert.equal(work.directionsBank[0], 6);
  assert.deepEqual(state.arguments(SCRIPT_CALL_ARGUMENTS), [1, 2, 3, 4, 5, 6, 0x1234, 0x5678]);
  assert.throws(() => state.argument(SCRIPT_CALL_ARGUMENTS), {
    reason: 'script_argument_position_open',
  });
});

test('task arguments capture the count then read each live argument word', () => {
  const wram = new Uint8Array(0x20000),
    mem = {
      wram,
      read8() {
        wram.set([0x34, 0x12, 0x67, 0x45]);
        return 4;
      },
    };
  assert.deepEqual(scriptCallState(mem).forScript(0), [0x1234, 0x4567]);
});

for (const failure of ['provider', 'method', 'count', 'word', 'append', null])
  test(`caller task append retains resolution order and failure state (${failure})`, () => {
    const steps = [],
      error = new Error('injected failure'),
      words = new Uint8Array(0x20000),
      mem = {
        read8() {
          steps.push('count');
          if (failure === 'count') throw error;
          return 4;
        },
        // Each argument word read selects the current argument store once.
        get wram() {
          steps.push('word');
          if (failure === 'word') throw error;
          return words;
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
    words.set([0x34, 0x12, 0x78, 0x56]);
    if (failure)
      assert.throws(
        () => appendScriptFrom(a, 7, scriptCallState(mem)),
        (caught) => caught === error,
      );
    else assert.equal(appendScriptFrom(a, 7, scriptCallState(mem)), 6);
    const expected = ['provider', 'provider', 'method', 'count', 'word', 'word', 'append'];
    assert.deepEqual(steps, failure ? expected.slice(0, expected.indexOf(failure) + 1) : expected);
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
      wram: new Uint8Array(0x20000).fill(0x12, 1, 2).fill(0x34, 0, 1),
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

for (const failure of ['target', 'native', null])
  test(`native publication retains its order and partial state (${failure})`, () => {
    const mem = {
      wram: new Uint8Array(0x20000),
      read16(at) {
        assert.equal(at, 0x82d7b8);
        if (failure === 'target') throw new Error('target');
        assert.deepEqual(scriptCallState(mem).arguments(2), [0, 0]);
        return 0x1234;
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
      assert.equal(natives.call(0, [0x12345, -2], {}), 0x5678);
      assert.equal(finishLeaf(natives.leaf), 0x5678);
    }
    assert.deepEqual(
      scriptCallState(mem).arguments(2),
      failure === 'target' ? [0, 0] : [failure ? 0x2345 : 0x5678, 0xfffe],
    );
    assert.equal(natives.calls, failure === 'target' ? 0 : 1);
    assert.equal(natives.depth, 0);
  });

test('native argument views follow resident owners, split words and replaced stores', () => {
  const first = new Uint8Array(0x20000),
    second = new Uint8Array(0x20000),
    mem = { wram: first };
  const caller = scriptCallState(mem);
  caller.setArgument(0, 0xabcd);
  caller.setArgument(1, 0x1234);
  assert.equal(readStateByte(first, 1), 0xab);
  assert.equal(readStateByte(first, 2), 0x34);
  const owned = detachObjectWork(first),
    slots = detachScratchSlots(first);
  caller.setArgument(1, 0x5566);
  assert.equal(owned.kind[0], 0xabcd);
  assert.equal(owned.x[0], 0x5566);
  assert.equal(first[0], 0);
  caller.setArgument(7, 0x9876);
  assert.equal(slots.run0e[0], 0x9876);
  assert.equal(caller.argument(7), 0x9876);
  mem.wram = second;
  caller.setArgument(0, 0x1357);
  detachObjectWork(second);
  caller.setArgument(0, 0x369c);
  assert.equal(objectWork(second).kind[0], 0x369c);
  assert.equal(second[0], 0);
  mem.wram = first;
  assert.equal(caller.argument(0), 0xabcd);
  assert.equal(caller.argument(7), 0x9876);
});

test('task signature callbacks cannot replace the already resolved collection method', () => {
  let caller;
  const mem = {
    read8() {
      caller.arguments = () => {
        throw new Error('replacement collection');
      };
      return 2;
    },
    wram: new Uint8Array(0x20000).fill(0x34, 0, 1).fill(0x12, 1, 2),
  };
  caller = scriptCallState(mem);
  assert.deepEqual(scriptCallState(mem).forScript(0), [0x1234]);
  assert.throws(() => scriptCallState(mem).forScript(0), /replacement collection/);
});
