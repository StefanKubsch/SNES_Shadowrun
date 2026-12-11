import test from 'node:test';
import assert from 'node:assert/strict';
import { OBJECT_WORK_FIELDS, detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import { scriptCallState } from '../src/state/script-calls.mjs';
import { FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SPRITE_BUFFER_FIELDS } from '../src/platform/sprite-buffer.mjs';
import { storageContract, blankMemory, WRAM } from './state-storage-contract.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
test('object arguments import once, own disjoint fields and round-trip diagnostic snapshots', () => {
  storageContract(OBJECT_WORK_FIELDS, detachObjectWork, [
    FRONTEND_FIELDS,
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    COMBAT_FIELDS,
    SPRITE_BUFFER_FIELDS,
  ]);
});

test('the live constructor installs independent shared object work before services run', () => {
  const game = new LiveGame({ rom: cartridgeImage() }),
    mem = game.memory,
    creation = objectCreationState(mem.wram);
  creation.kind = 0x1234;
  assert.equal(objectWork(mem.wram).kind[0], 0x1234);
  assert.equal(mem.read16(WRAM), 0x1234);
  assert.equal(mem.wram[0], 0);
  assert.equal(mem.wram[1], 0);
});

test('creation and overlapping caller views share the resident owner and ignore later raw bytes', () => {
  const mem = blankMemory(),
    creation = objectCreationState(mem.wram),
    action = objectActionState(mem.wram),
    caller = scriptCallState(mem);
  creation.kind = 0x1234;
  creation.itemRecord = 0x5678;
  const owner = detachObjectWork(mem.wram);
  mem.wram.fill(0xee, 0, 10);
  assert.equal(creation.kind, 0x1234);
  action.actionArgument = 0xabcd;
  assert.equal(owner.x[0], 0xabcd);
  assert.equal(creation.x, 0xabcd);
  caller.setArgument(1, 0x4567);
  assert.equal(creation.kind, 0x1234);
  assert.equal(creation.x, 0x4567);
  mem.write16(WRAM + 0x28, 0x9988);
  assert.equal(owner.itemRecord[0], 0x5699);
  assert.equal(mem.wram[0x29], 0);
  assert.equal(mem.wram[0], 0xee);
});
