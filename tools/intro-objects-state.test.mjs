import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSprites } from '../src/state/sprites.mjs';
import { introObjectState } from '../src/state/intro-objects.mjs';
import {
  clearIntroObjects,
  addNearObject,
  startFarObject,
  stepIntroFrame,
  drawSpriteGrid,
  introTables,
} from '../src/intro/intro-objects.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) {
      detachObjectStorage(side.mem.wram);
      detachFrontend(side.mem.wram);
      detachSprites(side.mem.wram);
    }
    return { mem: side.mem, wram: side.mem.wram, sound: () => {} };
  };
  test(`intro lists retain last-free allocation, adjacent slots and departure fractions (${detached})`, () => {
    const m = fixture(),
      state = introObjectState(m.wram);
    state.near.slot(0).x = 123;
    clearIntroObjects(m.wram);
    assert.equal(state.near.slot(0).x, 123);
    addNearObject(m, 20, 30, 0);
    startFarObject(m, 40, 50);
    assert.equal(state.near.slot(7).animation, 0);
    assert.equal(state.far.slot(7).animation, 0x28);
    assert.equal(state.near.slot(15).x, 40);
    assert.equal(state.near.slot(15).y, 50);
    state.frame = 100;
    state.far.slot(0).x = 0;
    state.far.slot(0).y = 4;
    state.far.slot(1).x = 0;
    state.far.slot(1).y = 0xffff;
    stepIntroFrame(m);
    assert.equal(state.far.slot(0).x, 0xffff);
    assert.equal(state.far.slot(1).x, 0xe200);
    assert.equal(state.far.slot(0).y, 4);
    assert.equal(state.far.slot(1).y, 0xf0ff);
    assert.equal(state.near.slot(2).animation, 0x1a);
  });
  test(`intro sprite guard retains the last write before exhaustion (${detached})`, () => {
    const m = fixture(),
      t = introTables(m.mem);
    let picture = 0;
    while (t.columns(picture) < 2) picture++;
    assert.throws(() => drawSpriteGrid(m, picture, t.left(picture), t.top(picture), 0x2000, 508), {
      reason: 'intro_oam_frontier',
      at: 512,
    });
    assert.equal(m.mem.read16(W.WRAM + W.OAM_SHADOW + 510), t.characters(picture) | 0x2000);
    assert.equal(m.mem.read8(W.WRAM + W.OAM_SHADOW + 508), 0);
  });
}
