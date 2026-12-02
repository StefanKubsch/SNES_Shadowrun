import test from 'node:test';
import assert from 'node:assert/strict';
import { appendScriptFrom, appendSelectedScriptFrom } from '../src/script/task-api.mjs';

for (const failure of ['provider', 'method', 'collect', 'append', null])
  test(`named task sources retain method resolution and failure order (${failure})`, () => {
    const steps = [],
      error = new Error('unavailable'),
      args = Object.freeze([0x1234, 0x5678]);
    const source = {
      forScript(script) {
        steps.push('collect');
        assert.equal(this, source);
        assert.equal(script, 7);
        if (failure === 'collect') throw error;
        return args;
      },
    };
    const tasks = {
      get append() {
        steps.push('method');
        if (failure === 'method') throw error;
        return function (script, received) {
          steps.push('append');
          assert.equal(this, tasks);
          assert.equal(script, 7);
          assert.equal(received, args);
          if (failure === 'append') throw error;
          return 6;
        };
      },
    };
    const a = {
      get tasks() {
        steps.push('provider');
        if (failure === 'provider') throw error;
        return tasks;
      },
      get mem() {
        return assert.fail('named source must not need caller memory');
      },
    };
    const run = () => appendScriptFrom(a, 7, source);
    if (failure) assert.throws(run, (e) => e === error);
    else assert.equal(run(), 6);
    const expected = ['provider', 'provider', 'method', 'collect', 'append'];
    assert.deepEqual(steps, failure ? expected.slice(0, expected.indexOf(failure) + 1) : expected);
  });

test('selected task sources retain distinct script observations after method resolution', () => {
  const steps = [];
  let script = 3;
  const selection = {
      get script() {
        steps.push(script);
        return script++;
      },
    },
    source = {
      forScript(id) {
        steps.push('collect');
        assert.equal(id, 4);
        return [0x1234];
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
  assert.equal(appendSelectedScriptFrom(a, selection, source), 8);
  assert.deepEqual(steps, ['method', 3, 4, 'collect']);
});
