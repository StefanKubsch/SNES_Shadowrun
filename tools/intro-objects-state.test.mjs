import { tableAt } from '../src/content/table-value.mjs';
import { frontendSpriteByte, frontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSpriteBuffer } from '../src/platform/sprite-buffer.mjs';
import { introObjectState } from '../src/state/intro-objects.mjs';
import {
  setIntroGridSprite,
  drawIntroSpriteGrid,
  clearIntroSpriteSizes,
  hideIntroSprites,
} from '../src/platform/intro-sprites.mjs';
import {
  clearIntroObjects,
  addNearObject,
  startFarObject,
  stepIntroFrame,
  introTables,
} from '../src/intro/intro-objects.mjs';
const fixture = () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  detachObjectStorage(side.mem.wram);
  detachFrontend(side.mem.wram);
  detachSpriteBuffer(side.mem.wram);
  return { mem: side.mem, wram: side.mem.wram, audio: new Proxy({}, { get: () => () => {} }) };
};
test(`intro lists retain last-free allocation, adjacent slots and departure fractions`, () => {
  const m = fixture(),
    state = introObjectState(m.wram);
  state.near.slot(0).x = 123;
  clearIntroObjects(m.wram);
  assert.equal(state.near.slot(0).x, 123);
  addNearObject(m, 20, 30, 0);
  startFarObject(m, 40, 50);
  assert.equal(state.near.slot(7).animation, 0);
  assert.equal(state.far.slot(7).animation, 0x28);
  assert.equal(state.far.slot(7).x, 40);
  assert.equal(state.far.slot(7).y, 50);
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
test(`intro sprite guard retains the last write before exhaustion`, () => {
  const m = fixture(),
    t = introTables(m.mem);
  let picture = 0;
  while (tableAt(t.columns, picture) < 2) picture++;
  assert.throws(
    () =>
      drawIntroSpriteGrid(
        m,
        picture,
        tableAt(t.left, picture),
        tableAt(t.top, picture),
        { palette: 0, priority: 2 },
        508,
      ),
    {
      reason: 'intro_oam_frontier',
      at: 512,
    },
  );
  assert.equal(
    frontendSpriteWord(m.mem.wram, 'entries', 510),
    tableAt(t.characters, picture) | 0x2000,
  );
  assert.equal(frontendSpriteByte(m.mem.wram, 'entries', 508), 0);
});
test('intro grid clips before reading rows and advances on the same live sprite sheet', () => {
  const { wram } = fixture(),
    reads = [],
    values = { columns: 2, left: 0, top: 0, characters: 0xfff8, rows: 2, spriteXBits: 1 },
    intro = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        name,
        {
          values: new Proxy([], {
            get() {
              reads.push(name);
              return value;
            },
          }),
        },
      ]),
    ),
    m = { mem: { gameContent: { cinematicTables: { intro } } }, wram },
    look = { palette: 0, priority: 2 };
  for (const x of [256, 0xffef]) {
    reads.length = 0;
    assert.equal(drawIntroSpriteGrid(m, 0, x, 0xfffc, look, 256), 256);
    assert.deepEqual(reads, ['columns', 'left']);
  }
  reads.length = 0;
  assert.equal(drawIntroSpriteGrid(m, 0, 0xfff8, 0xfffc, look, 256), 272);
  assert.deepEqual(reads, [
    'columns',
    'left',
    'top',
    'characters',
    'rows',
    'spriteXBits',
    'spriteXBits',
  ]);
  assert.deepEqual(
    [256, 260, 264, 268].map((at) => [
      frontendSpriteWord(wram, 'entries', at),
      frontendSpriteWord(wram, 'entries', at + 2),
    ]),
    [
      [0xfcf8, 0x1ff8],
      [0xfc00, 0x1ff9],
      [0x04f8, 0x2008],
      [0x0400, 0x2009],
    ],
  );
  assert.equal(frontendSpriteByte(wram, 'sizes', 0), 1);
});
test('intro sprite attributes add with carry and X bits retain the low-byte slot alias', () => {
  const m = fixture(),
    t = introTables(m.mem);
  clearIntroSpriteSizes(m.wram);
  setIntroGridSprite(t, m.wram, 256, 0xffff, 0x1234, { palette: 1, priority: 2 }, 0x3ff);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 256), 0x34ff);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 258), 0x25ff);
  // Entry 64's X high bit aliases entry 0, as in the original's byte-sized offset.
  assert.equal(frontendSpriteByte(m.wram, 'sizes', 0), tableAt(t.spriteXBits, 0));
  assert.equal(frontendSpriteByte(m.wram, 'sizes', 16), 0);
  hideIntroSprites(m.wram, 508);
  assert.equal(frontendSpriteWord(m.wram, 'entries', 508), 0xf0ff);
  assert.throws(() => hideIntroSprites(m.wram, 512), { reason: 'intro_oam_frontier', at: 512 });
  assert.equal(frontendSpriteByte(m.wram, 'sizes', 0), tableAt(t.spriteXBits, 0));
});
