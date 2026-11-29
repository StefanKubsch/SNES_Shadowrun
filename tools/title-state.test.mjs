import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { titleState, TITLE_RESOURCES as R } from '../src/state/title.mjs';
import { drawPrologueLine, moveTitleWindow } from '../src/frontend/title.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachSceneRoom(mem.wram);
      detachFrontend(mem.wram);
    }
    return mem;
  };
  test(`prologue retains centring, end delay and title workspace aliases (${detached})`, () => {
    const mem = fixture(),
      state = titleState(mem.wram),
      text = R.sourceBase + R.prologueText;
    mem.write8(text, 65);
    mem.write8(text + 1, 0);
    mem.write8(text + 2, 0);
    mem.write16(R.prologueFont + (65 - 32) * 2, 0xc065);
    mem.write16(R.prologueMap + 0x780, 0x9999);
    drawPrologueLine(mem);
    assert.equal(mem.read16(R.prologueMap + 0x780), 0);
    assert.equal(mem.read16(R.prologueMap + 0x79e), 0xc065);
    assert.equal(state.prologueRead, 2);
    assert.equal(state.upload, 2);
    drawPrologueLine(mem);
    assert.equal(state.prologueRead, 2);
    assert.equal(state.prologueDelay, 4000);
    assert.equal(state.speed, 4000);
    state.position = 0xffff;
    assert.equal(state.prologueScroll, 0xffff);
  });
  test(`title window retains byte wrap and one-line early exit (${detached})`, () => {
    const mem = fixture(),
      first = W.INTRO_WINDOW_HDMA,
      second = first + W.INTRO_WINDOW_ENTRY_BYTES,
      third = second + W.INTRO_WINDOW_ENTRY_BYTES;
    mem.write8(first, 0);
    mem.write8(second, 255);
    mem.write8(third, 123);
    moveTitleWindow(mem.wram);
    assert.deepEqual([mem.read8(first), mem.read8(second), mem.read8(third)], [255, 0, 0]);
    mem.write8(first, 1);
    mem.write8(second, 7);
    mem.write8(third, 8);
    moveTitleWindow(mem.wram);
    assert.deepEqual([mem.read8(first), mem.read8(second), mem.read8(third)], [1, 7, 8]);
  });
}
