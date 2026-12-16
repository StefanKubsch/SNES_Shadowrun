import test from 'node:test';
import assert from 'node:assert/strict';
import { bootState } from '../src/state/boot.mjs';
import { resetHardware } from '../src/platform/system.mjs';
import { publishResetResidue } from '../src/state/boot.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { bootScreensInPlace } from '../src/frontend/boot-screens.mjs';
import { readStateByte, writeStateByte } from '../src/state/objects.mjs';

test('boot clearing is deferred until the startup action executes', () => {
  const wram = new Uint8Array(0x20000).fill(0xa5);
  const steps = bootScreensInPlace({ a: { mem: { wram } } }, {});
  const action = steps.next().value;
  assert.equal(bootState(wram).clearedWord, 0xa5a5);
  action();
  assert.equal(bootState(wram).clearedWord, 0);
  assert.equal(readStateByte(wram, 0xf), 0xa5);
  assert.equal(readStateByte(wram, 0x12), 0xa5);
});

test('boot workspace shares words without clearing adjacent storage', () => {
  const wram = new Uint8Array(0x20000).fill(0xa5),
    state = bootState(wram);
  assert.equal(bootState(wram), state);
  state.clearedWord = 0x12345;
  assert.deepEqual(
    [0xf, 0x10, 0x11, 0x12].map((at) => readStateByte(wram, at)),
    [0xa5, 0x45, 0x23, 0xa5],
  );
  writeStateByte(wram, 0x11, 0x67);
  assert.equal(state.clearedWord, 0x6745);
  state.clearedWord = 0;
  assert.equal(readStateByte(wram, 0xf), 0xa5);
  assert.equal(readStateByte(wram, 0x12), 0xa5);
});

test('reset publishes residue after blanking and retains the first byte on failure', () => {
  for (const failure of ['blank', 'second', null]) {
    const wram = new Uint8Array(0x20000).fill(0xa5),
      mem = workspaceMemory(wram),
      events = [];
    mem.write8 = (at, value) => {
      events.push(['memory', at, value]);
      if (at === 0x1ff && failure === 'second') throw new Error('second');
      writeStateByte(wram, at, value);
    };
    const port = {
      write(at, value, width, site) {
        events.push(['port', site]);
        if (site === 0xe39a && failure === 'blank') throw new Error('blank');
      },
    };
    if (failure)
      assert.throws(() => resetHardware(port, () => publishResetResidue(mem)), new RegExp(failure));
    else resetHardware(port, () => publishResetResidue(mem));
    assert.equal(readStateByte(wram, 0x1fe), failure === 'blank' ? 0xa5 : 0x80);
    assert.equal(readStateByte(wram, 0x1ff), failure ? 0xa5 : 0x80);
    assert.equal(readStateByte(wram, 0x1fd), 0xa5);
    assert.equal(readStateByte(wram, 0x200), 0xa5);
    if (failure !== 'blank')
      assert.deepEqual(events.slice(7, 10), [
        ['port', 0xe39a],
        ['memory', 0x1fe, 0x80],
        ['memory', 0x1ff, 0x80],
      ]);
  }
});
