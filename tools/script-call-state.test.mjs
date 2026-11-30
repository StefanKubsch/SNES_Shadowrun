import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptCallState } from '../src/state/script-calls.mjs';
import {
  leafArgument,
  setLeafWord,
  setLeafResult,
  finishLeaf,
} from '../src/system/native-leaf-support.mjs';
import { argumentWords } from '../src/script/task-api.mjs';
import { ScriptNatives } from '../src/script/natives.mjs';
import { detachFrontend, FRONTEND_FIELDS } from '../src/state/frontend.mjs';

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
  assert.deepEqual(argumentWords(mem, 0), [0x1234, 0x4568]);
  assert.equal(reads, 2);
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
