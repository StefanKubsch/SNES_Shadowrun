import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteState, PALETTE_CAPACITY } from '../src/platform/palette-state.mjs';
import { storageContract } from './state-storage-contract.mjs';
import {
  PALETTE_BUFFER_FIELDS,
  detachPaletteBuffers,
  paletteBuffers,
} from '../src/platform/palette-buffers.mjs';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import { SCENE_ROOM_FIELDS, detachSceneRoom } from '../src/state/scene-room.mjs';
import { resetScenePalettes } from '../src/platform/scene-palettes.mjs';
import { advancePaletteCycles } from '../src/platform/palette-cycles.mjs';
import { paletteSlotInPlace, clearPaletteSlots } from '../src/platform/object-palettes.mjs';
import { resetFixedColour, applyColourEffect } from '../src/platform/fixed-colour.mjs';
import * as W from './original-wram.mjs';

for (const fail of [false, true]) {
  test(`scene palette reset ${fail ? 'retains its prefix on channel failure' : 'finishes after channel setup'}`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null),
      state = paletteState(mem.wram),
      failure = new Error('channel setup failed');
    state.sceneCount = 3;
    state.sceneUpload = 9;
    state.requestPointer = 0x1234;
    state.cycleCount = 1;
    state.cycle(0).step = 7;
    state.cycle(0).progress = 8;
    state.cycle(0).index = 9;
    state.cycle(0).direction = 0x8123;
    state.cycle(0).table = 0x4567;
    let called = false;
    const video = {
      setUpDma() {
        called = true;
        assert.equal(state.sceneCount, 0);
        for (let index = 0; index < PALETTE_CAPACITY.scene; index++)
          assert.equal(state.readSceneSlot(index * 2), 0xffff);
        assert.deepEqual(
          [state.sceneUpload, state.requestPointer, state.cycleCount, state.cycle(0).step],
          [9, 0x1234, 1, 7],
        );
        if (fail) throw failure;
        state.sceneUpload = 11;
        state.cycle(0).progress = 12;
      },
    };
    if (fail)
      assert.throws(
        () => resetScenePalettes(mem.wram, video),
        (error) => error === failure,
      );
    else resetScenePalettes(mem.wram, video);
    assert.equal(called, true);
    assert.deepEqual(
      [
        state.sceneUpload,
        state.requestPointer,
        state.cycleCount,
        state.cycle(0).step,
        state.cycle(0).progress,
        state.cycle(0).index,
      ],
      fail ? [9, 0x1234, 1, 7, 8, 9] : [0, 0, 0, 0, 0, 0],
    );
    assert.deepEqual([state.cycle(0).direction, state.cycle(0).table], [0x8123, 0x4567]);
  });
}

test(`palette lifecycle preserves guards, cycle order and effect priority`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachSceneRoom(mem.wram);
  const state = paletteState(mem.wram),
    first = state.cycle(0),
    second = state.cycle(1);
  first.direction = 0x8000;
  first.table = 0x9000;
  second.step = 1;
  second.progress = 0x7f;
  assert.equal(advancePaletteCycles(mem.wram), 0);
  assert.equal(second.progress, 0x7f);
  first.step = 1;
  first.progress = 0x7f;
  first.count = 0;
  first.index = 0;
  assert.equal(advancePaletteCycles(mem.wram), 0);
  assert.equal(first.index, 0xffff);
  assert.equal(state.requestPointer, 0x8fff);
  assert.equal(second.progress, 0x7f);
  resetScenePalettes(mem.wram);
  assert.equal(state.cycleCount, 0);
  assert.equal(first.step, 0);
  assert.equal(second.progress, 0);
  assert.equal(first.direction, 0x8000);
  assert.equal(first.table, 0x9000);
  assert.equal(state.readSceneSlot(0), 0xffff);
  clearPaletteSlots(mem.wram);
  assert.equal(paletteSlotInPlace(mem.wram, 0), 0);
  assert.equal(paletteSlotInPlace(mem.wram, 0), 0);
  assert.equal(paletteSlotInPlace(mem.wram, 1), 2);
  assert.equal(state.uploadBytes, 4);
  assert.equal(state.readUpload(2), 2);
  assert.throws(() => paletteSlotInPlace(mem.wram, 0xffff), {
    taskBoundary: true,
    reason: 'state_index_open',
    name: 'objectPaletteSlots',
  });
  // Upload entries past the eight list words continue on the object palette slots.
  clearPaletteSlots(mem.wram);
  state.uploadBytes = 16;
  assert.equal(paletteSlotInPlace(mem.wram, 5), 16);
  assert.equal(state.readObjectSlot(0), 10);
  clearPaletteSlots(mem.wram);
  const invalidUpload = 0x2000 - W.PALETTE_UPLOAD_LIST - 1;
  state.uploadBytes = invalidUpload;
  assert.throws(() => paletteSlotInPlace(mem.wram, 0), {
    taskBoundary: true,
    reason: 'continued_field_open',
    offset: invalidUpload,
  });
  // The allocation precedes the upload-list guard in the source. Do not turn
  // this malformed-input path into an atomic operation during state migration.
  assert.equal(state.readObjectSlot(0), invalidUpload);
  assert.equal(state.uploadBytes, invalidUpload);
  const writes = [],
    video = {
      setFixedColour: (value) => writes.push(['colour', value]),
      setColourMathLayers: (value) => writes.push(['layers', value]),
    },
    runtime = { mem, wram: mem.wram, video };
  resetFixedColour(runtime);
  assert.equal(state.colourPhase, 0x180);
  state.colourRequest = 0x8007;
  writes.length = 0;
  applyColourEffect(runtime);
  assert.equal(state.colourRequest, 4);
  assert.deepEqual(writes, [
    ['colour', 0xe0],
    ['layers', 0],
  ]);
  state.colourRequest = 3;
  applyColourEffect(runtime);
  assert.equal(state.colourRequest, 2);
  state.colourPhase = 0x140;
  assert.equal(applyColourEffect(runtime), 0x180);
  assert.equal(state.colourRequest, 0);
});

test('palette upload lists import and project through the platform without overlapping game state', () => {
  storageContract(PALETTE_BUFFER_FIELDS, detachPaletteBuffers, [SCENE_ROOM_FIELDS]);
});

test('clearing object palette slots preserves upload records and unrelated scene state', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachSceneRoom(mem.wram);
  detachPaletteBuffers(mem.wram);
  const state = paletteState(mem.wram);
  state.uploadBytes = 16;
  state.writeUpload(0, 0x1234);
  state.sceneCount = 3;
  state.requestPointer = 0x4567;
  state.writeSceneSlot(0, 0x6789);
  state.cycle(0).step = 7;
  for (let index = 0; index < PALETTE_CAPACITY.objects; index++)
    state.writeObjectSlot(index * 2, index * 2);
  clearPaletteSlots(mem.wram);
  assert.equal(state.uploadBytes, 0);
  for (let index = 0; index < PALETTE_CAPACITY.objects; index++)
    assert.equal(state.readObjectSlot(index * 2), 0xffff);
  assert.deepEqual(
    [
      state.readUpload(0),
      state.sceneCount,
      state.requestPointer,
      state.readSceneSlot(0),
      state.cycle(0).step,
    ],
    [0x1234, 3, 0x4567, 0x6789, 7],
  );
  // The ninth upload word still aliases the first slot, including after clearing.
  assert.equal(state.readUpload(16), 0xffff);
  state.writeUpload(16, 0x2345);
  assert.equal(state.readObjectSlot(0), 0x2345);
});

test('palette owner bytes and frame views share cycle lengths and request boundaries', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = paletteState(mem.wram),
    frame = frameJobsState(mem.wram),
    buffers = paletteBuffers(mem.wram);
  state.cycle(0).bytes = 6;
  assert.equal(frame.cycleBytes, 6);
  buffers.paletteBytes[0] = 10;
  assert.equal(frame.cycleBytes, 10);
  state.cycle(1).direction = 0x8123;
  assert.equal(frame.cycleDirection(2), 0x8123);
  assert.throws(() => frame.cycleDirection(1), {
    reason: 'state_index_open',
    name: 'paletteDirection',
  });
  // An odd word crosses from the last cycle index into the frame request owner.
  mem.write16(0x7e1cd9, 0x1234);
  assert.equal(state.cycle(1).index, 0x3400);
  assert.equal(frame.cyclePointer, 0x12);
  state.cycleCount = 1.5;
  assert.equal(buffers.paletteEnd[0], 3);
  // The byte offset behind the last active cycle retains its adjacent step alias.
  mem.write16(0x7e1cbd, 0x5678);
  assert.equal(buffers.paletteEnd[0], 0x7803);
  assert.equal(state.cycle(0).step, 0x56);
  assert.equal(state.cycleCount, 0x7803 / 2);
});
