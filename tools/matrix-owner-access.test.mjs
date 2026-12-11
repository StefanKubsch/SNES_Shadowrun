import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixSceneState } from '../src/state/matrix-scene.mjs';
import { matrixWorldState } from '../src/state/matrix-world.mjs';
import { matrixTextWindowState } from '../src/state/matrix-text.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import * as W from '../src/data/wram.mjs';

test('Matrix world, scene and text share word/byte owners installed after their views', () => {
  const mem = blankMemory(),
    world = matrixWorldState(mem),
    scene = matrixSceneState(mem),
    text = matrixTextWindowState(mem);
  for (const detach of [
    detachObjectStorage,
    detachMatrix,
    detachSceneRoom,
    detachFrontend,
    detachObjectWork,
    detachScratchSlots,
  ])
    detach(mem.wram);
  scene.health = 0x1234;
  assert.equal(world.health, 0x1234);
  assert.equal(text.health, 0x1234);
  scene.healthByte = 0xab;
  assert.equal(world.health, 0x12ab);
  assert.equal(text.health, 0x12ab);
  world.persona.x = 0x1122;
  mem.write8(W.WRAM + W.MATRIX_PERSONA_X + 2, 0x33);
  assert.equal(world.object(1).x, 0x3311);
  world.object(1).x = 0x4455;
  assert.equal(scene.personaX, 0x5522);
  scene.extraNodes = 0xabcd;
  scene.system = 0x12;
  assert.equal(scene.extraNodes, 0x12cd);
  scene.messages = 0x98;
  assert.equal(text.messages, 0x98);
  scene.textCursor = 0x2468;
  assert.equal(text.textCursor, 0x2468);
  scene.padHeld = 0x369c;
  assert.equal(world.held, 0x369c);
  for (const at of [W.MATRIX_HEALTH, W.MATRIX_PERSONA_X, W.MATRIX_TEXT_CURSOR, W.PAD_HELD])
    assert.equal(mem.wram[at], 0);
});
