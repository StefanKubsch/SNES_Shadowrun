import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteState } from '../src/state/palettes.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { clearPaletteSlots, resetScenePalettes } from '../src/game/game-screen.mjs';
import { advancePaletteCycles } from '../src/game/palette-cycles.mjs';
import { paletteSlotInPlace } from '../src/game/palette-slots.mjs';
import { resetFixedColour, applyColourEffect } from '../src/game/fixed-colour.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`palette lifecycle preserves guards, cycle order and effect priority (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachSceneRoom(mem.wram);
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
      reason: 'palette_slot_required',
      base: W.PALETTE_SLOTS,
      index: 0xfffe,
    });
    clearPaletteSlots(mem.wram);
    const invalidUpload = 0x2000 - W.PALETTE_UPLOAD_LIST - 1;
    state.uploadBytes = invalidUpload;
    assert.throws(() => paletteSlotInPlace(mem.wram, 0), {
      taskBoundary: true,
      reason: 'palette_slot_required',
      base: W.PALETTE_UPLOAD_LIST,
      index: invalidUpload,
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
