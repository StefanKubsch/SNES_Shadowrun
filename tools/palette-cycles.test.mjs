import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { advancePaletteCycles } from '../src/platform/palette-cycles.mjs';

for (const { name, direction, old, count, table, index, request } of [
  {
    name: 'forward wrap',
    direction: 0,
    old: 2,
    count: 3,
    table: 0x9000,
    index: 0,
    request: 0x9000,
  },
  {
    name: 'reverse wrap',
    direction: 0x8000,
    old: 0,
    count: 3,
    table: 0x9000,
    index: 2,
    request: 0x9004,
  },
  {
    name: 'reverse empty cycle',
    direction: 0x8000,
    old: 0,
    count: 0,
    table: 0x9000,
    index: 0xffff,
    request: 0x8fff,
  },
  {
    name: 'index shift carry',
    direction: 0,
    old: 0x7fff,
    count: 0xffff,
    table: 0x9000,
    index: 0x8000,
    request: 0x9001,
  },
  {
    name: 'zero request overwrites a pending request',
    direction: 0,
    old: 2,
    count: 3,
    table: 0,
    index: 0,
    request: 0,
  },
]) {
  test(`palette cycle ${name}`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null),
      state = paletteState(mem.wram),
      first = state.cycle(0),
      second = state.cycle(1);
    Object.assign(first, { step: 1, progress: 0x7f, direction, index: old, count, table });
    Object.assign(second, { step: 1, progress: 0x7f, index: 7 });
    state.requestPointer = 0x1234;
    state.requestSlotOffset = 2;
    assert.equal(advancePaletteCycles(mem.wram), 0);
    assert.deepEqual(
      [first.progress, first.index, state.requestPointer, state.requestSlotOffset],
      [0, index, request, 0],
    );
    assert.deepEqual([second.progress, second.index], [0x7f, 7]);
  });
}

test('a zero step stops the pass; an accumulating first cycle allows the second request', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = paletteState(mem.wram),
    first = state.cycle(0),
    second = state.cycle(1);
  Object.assign(first, { step: 0, progress: 0 });
  Object.assign(second, { step: 1, progress: 0x7f, index: 0, count: 3, table: 0x9000 });
  state.requestPointer = 0x1234;
  assert.equal(advancePaletteCycles(mem.wram), 0);
  assert.deepEqual([second.progress, state.requestPointer], [0x7f, 0x1234]);
  first.step = 1;
  assert.equal(advancePaletteCycles(mem.wram), 2);
  assert.deepEqual(
    [first.progress, second.progress, second.index, state.requestPointer, state.requestSlotOffset],
    [1, 0, 1, 0x9002, 2],
  );
  second.progress = 0;
  assert.equal(advancePaletteCycles(mem.wram), 4);
  assert.deepEqual([first.progress, second.progress, state.requestPointer], [2, 1, 0x9002]);
});
