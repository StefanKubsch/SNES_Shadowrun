import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { applyColourEffect, resetFixedColour } from '../src/platform/fixed-colour.mjs';

for (const { name, run, request, beforeRequest, beforePhase, afterRequest } of [
  {
    name: 'initialization',
    run: resetFixedColour,
    request: 7,
    beforeRequest: 0,
    beforePhase: 0x180,
    afterRequest: 0x7777,
  },
  {
    name: 'reset priority',
    run: applyColourEffect,
    request: 0x8007,
    beforeRequest: 4,
    beforePhase: 0x140,
    afterRequest: 0x7777,
  },
  {
    name: 'flash priority',
    run: applyColourEffect,
    request: 3,
    beforeRequest: 3,
    beforePhase: 0x140,
    afterRequest: 2,
  },
  {
    name: 'grey ramp completion',
    run: applyColourEffect,
    request: 2,
    beforeRequest: 2,
    beforePhase: 0x180,
    afterRequest: 0,
  },
  {
    name: 'red ramp',
    run: applyColourEffect,
    request: 4,
    beforeRequest: 4,
    beforePhase: 0x150,
    afterRequest: 0x7777,
  },
]) {
  for (const fail of [false, true]) {
    test(`colour ${name} retains callback publication order${fail ? ' on failure' : ''}`, () => {
      const mem = new VmMemory(cartridge.rom, undefined, null),
        state = paletteState(mem.wram),
        failure = new Error('colour output failed');
      mem.gameContent = cartridge.gameContent;
      state.colourRequest = request;
      state.colourPhase = 0x140;
      let observed = false;
      const video = {
        setFixedColour() {
          if (observed) return;
          observed = true;
          assert.deepEqual([state.colourRequest, state.colourPhase], [beforeRequest, beforePhase]);
          state.colourRequest = 0x7777;
          state.colourPhase = 0x4444;
        },
        setColourMathLayers() {
          if (fail) throw failure;
        },
      };
      const action = () => run({ mem, wram: mem.wram, video });
      if (fail) assert.throws(action, (error) => error === failure);
      else action();
      assert.equal(observed, true);
      assert.deepEqual(
        [state.colourRequest, state.colourPhase],
        [fail ? 0x7777 : afterRequest, 0x4444],
      );
    });
  }
}

test('a ramp source failure preserves the advanced phase without colour output', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = paletteState(mem.wram),
    failure = new Error('ramp source unavailable');
  state.colourRequest = 2;
  state.colourPhase = 0x140;
  mem.read8 = () => {
    throw failure;
  };
  const video = {
    setFixedColour() {
      assert.fail('output before source');
    },
    setColourMathLayers() {
      assert.fail('output before source');
    },
  };
  assert.throws(
    () => applyColourEffect({ mem, wram: mem.wram, video }),
    (error) => error === failure,
  );
  assert.deepEqual([state.colourRequest, state.colourPhase], [2, 0x180]);
});
