import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { PALETTE_BUFFER_FIELDS } from '../src/platform/palette-buffers.mjs';
import { resetScenePalettes, scenePaletteSlot } from '../src/platform/scene-palettes.mjs';

const fixture = (record) => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = { cycleRecords: { byPalette: new Map([[0, 1]]), records: [record] } };
  resetScenePalettes(mem.wram);
  return { mem, state: paletteState(mem.wram) };
};

test('scene palette cache hits retain the slot and do not reread cycle content', () => {
  const { mem, state } = fixture({ direction: 0x8003, bytes: 6, step: 7, count: 8, colours: 9 });
  assert.equal(scenePaletteSlot(mem, mem.wram, 0), 1);
  assert.deepEqual(
    [state.sceneCount, state.readSceneList(2), state.cycleRecord, state.cycleCount],
    [1, 0, 1, 1],
  );
  const cycle = state.cycle(0);
  assert.deepEqual(
    [
      cycle.direction,
      cycle.bytes,
      cycle.step,
      cycle.count,
      cycle.table,
      cycle.progress,
      cycle.index,
    ],
    [0x8013, 6, 7, 8, 9, 0, 0],
  );
  mem.gameContent.cycleRecords.byPalette.get = () => assert.fail('cached cycle lookup');
  assert.equal(scenePaletteSlot(mem, mem.wram, 0), 1);
  assert.equal(state.cycleCount, 1);
});

test('full cycle slots still publish the matched record without reading its fields', () => {
  const { mem, state } = fixture(
    new Proxy(
      {},
      {
        get() {
          assert.fail('full cycle fields');
        },
      },
    ),
  );
  state.cycleCount = 2;
  assert.equal(scenePaletteSlot(mem, mem.wram, 0), 1);
  assert.deepEqual([state.sceneCount, state.cycleRecord, state.cycleCount], [1, 1, 2]);
});

test('a cycle field failure retains the allocated palette and earlier cycle fields', () => {
  const failure = new Error('cycle step unavailable');
  const { mem, state } = fixture({
    direction: 0x8003,
    bytes: 6,
    get step() {
      throw failure;
    },
  });
  assert.throws(
    () => scenePaletteSlot(mem, mem.wram, 0),
    (error) => error === failure,
  );
  const cycle = state.cycle(0);
  assert.deepEqual(
    [
      state.sceneCount,
      state.readSceneSlot(0),
      state.readSceneList(2),
      state.cycleRecord,
      state.cycleCount,
    ],
    [1, 1, 0, 1, 0],
  );
  assert.deepEqual(
    [cycle.direction, cycle.bytes, cycle.step, cycle.count, cycle.table],
    [0x8013, 6, 0, 0, 0],
  );
});

test('an overflowing scene upload list fails after publishing the allocated slot and count', () => {
  const { mem, state } = fixture({});
  state.sceneCount = PALETTE_BUFFER_FIELDS.paletteList.count - 1;
  state.cycleRecord = 0x1234;
  assert.throws(() => scenePaletteSlot(mem, mem.wram, 0), {
    reason: 'state_index_open',
    name: 'paletteList',
  });
  assert.deepEqual([state.sceneCount, state.readSceneSlot(0), state.cycleRecord], [8, 8, 0x1234]);
});
