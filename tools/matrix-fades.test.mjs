import test from 'node:test';
import assert from 'node:assert/strict';
import { fadeMatrixToWhite, fadeMatrixFromWhite } from '../src/platform/matrix-fades.mjs';

const makeVideo = (name, calls) =>
  Object.fromEntries(
    [
      ['setColourSelect', 'select'],
      ['setColourMathLayers', 'math'],
      ['setFixedColour', 'fixed'],
      ['setMainLayers', 'main'],
      ['setSubLayers', 'sub'],
    ].map(([method, label]) => [method, (value) => calls.push([name, label, value])]),
  );
function* wait() {
  yield 'frame';
}

for (const [direction, fade] of [
  ['to', fadeMatrixToWhite],
  ['from', fadeMatrixFromWhite],
]) {
  test(`Matrix fade ${direction} white retains all levels, waits and video observation points`, () => {
    const calls = [],
      first = makeVideo('first', calls),
      second = makeVideo('second', calls),
      context = { video: first },
      sequence = fade(context, wait);
    assert.deepEqual(calls, []);
    let next = sequence.next();
    assert.deepEqual(
      calls.map((row) => row.slice(0, 2)),
      direction === 'to'
        ? [
            ['first', 'select'],
            ['first', 'math'],
          ]
        : [['first', 'main']],
    );
    for (let index = 0; index < 32; index++) {
      assert.deepEqual(next, { value: 'frame', done: false });
      const count = calls.length,
        action = sequence.next();
      assert.equal(typeof action.value, 'function');
      assert.equal(calls.length, count);
      // The context changes after the step is prepared, before it executes.
      context.video = second;
      action.value();
      const level = direction === 'to' ? index : 31 - index;
      assert.deepEqual(calls.at(-1), [
        direction === 'to' ? 'second' : 'first',
        'fixed',
        0xe0 | level,
      ]);
      next = sequence.next();
    }
    if (direction === 'from') {
      assert.equal(typeof next.value, 'function');
      const count = calls.length;
      next.value();
      assert.deepEqual(
        calls.slice(count).map((row) => row.slice(0, 2)),
        [
          ['first', 'sub'],
          ['first', 'main'],
          ['first', 'math'],
          ['first', 'select'],
          ['first', 'fixed'],
        ],
      );
      assert.deepEqual(calls.at(-1), ['first', 'fixed', 0xe0]);
      next = sequence.next();
    }
    assert.equal(next.done, true);
  });

  test(`Matrix fade ${direction} white stops after a failed first wait without a level write`, () => {
    const calls = [],
      context = { video: makeVideo('first', calls) },
      failure = new Error('frame wait failed'),
      sequence = fade(context, wait);
    assert.equal(sequence.next().value, 'frame');
    const prefix = calls.slice();
    assert.throws(
      () => sequence.throw(failure),
      (error) => error === failure,
    );
    assert.deepEqual(calls, prefix);
    assert.ok(calls.every((row) => row[1] !== 'fixed'));
    assert.equal(sequence.next().done, true);
  });
}
