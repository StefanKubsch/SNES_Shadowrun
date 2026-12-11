// The game's sprite list in neutral fields (src/state/sprites.mjs) and its OAM form in
// the platform layer (src/platform/sprite-buffer.mjs): the old buffer bytes have one
// owner, byte writers reach the neutral fields, the projection keeps the buffer layout,
// and the picture back end takes the list as the SNES back end takes it from memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRITE_HIDDEN_TOP, spriteTable } from '../src/state/sprites.mjs';
import {
  SPRITE_BUFFER_FIELDS,
  detachSpriteBuffer,
  oamFieldBytes,
  writeOamFields,
} from '../src/platform/sprite-buffer.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { withBases } from './state-layout-fields.mjs';
import { blankMemory, WRAM } from './state-storage-contract.mjs';
import { toWram, restoreWram } from './to-wram.mjs';
import { PictureVideo } from '../src/video/picture-video.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { SPRITE_BUFFER, SPRITE_SIZE_TABLE } from '../src/data/wram.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
const OAM_BYTES = 544,
  PRIORITY_ROTATION_WORD = 0x8000;
const pattern = () => Uint8Array.from({ length: OAM_BYTES }, (_, n) => (n * 37 + 11) & 0xff);
const oamFields = () => ({
  x: new Uint8Array(128),
  y: new Uint8Array(128),
  name: new Uint8Array(128),
  attributes: new Uint8Array(128),
  sizes: new Uint8Array(32),
});

test('the OAM buffer bytes have no other owner', () => {
  const occupied = new Map();
  for (const [owner, schema] of [
    ['sprites', SPRITE_BUFFER_FIELDS],
    ['combat', COMBAT_FIELDS],
    ['sceneRoom', SCENE_ROOM_FIELDS],
    ['frontend', FRONTEND_FIELDS],
    ['matrix', MATRIX_FIELDS],
  ])
    for (const [name, { base, count, bytes = 2, stride = bytes }] of Object.entries(
      withBases(schema),
    ))
      for (let i = 0; i < count; i++)
        for (let n = 0; n < bytes; n++) {
          const at = base + i * stride + n;
          assert.equal(occupied.get(at), undefined, `${owner}.${name} at ${at.toString(16)}`);
          occupied.set(at, owner);
        }
  for (let at = SPRITE_BUFFER; at < SPRITE_BUFFER + OAM_BYTES; at++)
    assert.equal(occupied.get(at), 'sprites');
});

test('the list imports the buffer once and the projection gives every byte back', () => {
  const mem = blankMemory(),
    sent = pattern();
  mem.wram.set(sent, SPRITE_BUFFER);
  const before = mem.wram.slice(),
    list = detachSpriteBuffer(mem.wram);
  assert.equal(detachSpriteBuffer(mem.wram), list);
  assert.deepEqual(toWram(mem).subarray(SPRITE_BUFFER, SPRITE_BUFFER + OAM_BYTES), sent);
  assert.deepEqual(mem.wram, before, 'neither reads nor projection change the store');
  const target = blankMemory();
  detachSpriteBuffer(target.wram);
  restoreWram(target, toWram(mem));
  assert.deepEqual(toWram(target), toWram(mem));
});

test('byte writers reach the neutral fields', () => {
  const mem = blankMemory(),
    list = detachSpriteBuffer(mem.wram);
  mem.write8(WRAM + SPRITE_BUFFER + 4 * 5, 0x40);
  mem.write8(WRAM + SPRITE_BUFFER + 4 * 5 + 1, 0x50);
  mem.write16(WRAM + SPRITE_BUFFER + 4 * 5 + 2, 0xf523);
  mem.write8(WRAM + SPRITE_SIZE_TABLE + 1, 0x0b);
  assert.deepEqual(
    [list.x[5], list.y[5], list.picture[5], list.palette[5], list.priority[5]],
    [0x40, 0x51, 0x123, 2, 3],
  );
  assert.deepEqual([list.vFlip[5], list.hFlip[5], list.large[5]], [1, 1, 1]);
  assert.deepEqual([list.x[4], list.large[4]], [0x100, 1]);
  assert.equal(mem.wram[SPRITE_BUFFER + 4 * 5], 0, 'the raw buffer stays untouched');
  assert.equal(mem.read16(WRAM + SPRITE_BUFFER + 4 * 5 + 2), 0xf523);
  list.y[6] = SPRITE_HIDDEN_TOP;
  assert.equal(mem.read8(WRAM + SPRITE_BUFFER + 4 * 6 + 1), 0xf0);
});

test('the OAM fields give the buffer bytes in OAM order', () => {
  const mem = blankMemory(),
    sent = pattern();
  mem.wram.set(sent, SPRITE_BUFFER);
  const fields = writeOamFields(detachSpriteBuffer(mem.wram), oamFields());
  assert.deepEqual(oamFieldBytes(fields), sent);
});

test('the picture back end takes the sprite list as it takes the bytes', () => {
  const mem = blankMemory(),
    list = detachSpriteBuffer(mem.wram);
  const sent = pattern();
  sent.forEach((value, n) => mem.write8(WRAM + SPRITE_BUFFER + n, value));
  const fromList = new PictureVideo(mem),
    fromBytes = new PictureVideo(mem);
  for (const v of [fromList, fromBytes]) {
    v.setDisplay(0x80);
    v.setUpDma([[2, { to: 'oam', source: WRAM }]], ['mode', 'target', 'bank']);
  }
  fromList.sendOamBuffer(SPRITE_BUFFER, OAM_BYTES, PRIORITY_ROTATION_WORD, list);
  fromBytes.sendOamBuffer(SPRITE_BUFFER, OAM_BYTES, PRIORITY_ROTATION_WORD);
  assert.deepEqual(fromList.oam, sent);
  assert.deepEqual(fromBytes.oam, sent);
  assert.deepEqual(fromList.settings(), fromBytes.settings());
  assert.equal(fromList.oamByte, fromBytes.oamByte);
});

test('the live loop keeps the sprite list as neutral state', () => {
  const game = new LiveGame({ rom: cartridgeImage() });
  spriteTable(game.memory.wram).y[3] = SPRITE_HIDDEN_TOP;
  assert.equal(game.memory.read8(WRAM + SPRITE_BUFFER + 4 * 3 + 1), 0xf0);
});
