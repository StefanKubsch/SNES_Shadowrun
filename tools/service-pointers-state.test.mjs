import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVICE_POINTER_FIELDS,
  detachServicePointers,
  servicePointers,
} from '../src/state/service-pointers.mjs';
import { AUDIO_WORK_FIELDS } from '../src/state/audio-work.mjs';
import { OBJECT_WORK_FIELDS } from '../src/state/object-work.mjs';
import { FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SPRITE_FIELDS } from '../src/state/sprites.mjs';
import { SCRATCH_SLOT_FIELDS } from '../src/state/scratch-slots.mjs';
import { UNPACKING_FIELDS } from '../src/state/unpacking-work.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import { sceneBuildingState } from '../src/state/scene-building.mjs';
import { readStateByte, writeStateByte } from '../src/state/objects.mjs';
import { storageContract, blankMemory } from './state-storage-contract.mjs';

test('service pointers import once and own bytes no other owner holds', () => {
  storageContract(SERVICE_POINTER_FIELDS, detachServicePointers, [
    AUDIO_WORK_FIELDS,
    OBJECT_WORK_FIELDS,
    FRONTEND_FIELDS,
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    COMBAT_FIELDS,
    SPRITE_FIELDS,
    SCRATCH_SLOT_FIELDS,
    UNPACKING_FIELDS,
  ]);
});

test('room cursors, portrait source, member record and depth mode share the owner', () => {
  const { wram } = blankMemory();
  const room = roomTransitionState(wram),
    jobs = frameJobsState(wram),
    scene = sceneBuildingState(wram);
  room.points.offset = 0x1234;
  detachServicePointers(wram);
  wram.fill(0xee, 0xf3, 0xff);
  wram[0x0d14] = wram[0x0d15] = 0xee;
  assert.equal(room.points.offset, 0x1234);
  room.points.bank = 0x8c;
  room.sight.offset = 0xfffe;
  room.sight.bank = 0x8d;
  jobs.portraitPointer = 0x4321;
  jobs.portraitBank = 0x9a;
  writeStateByte(wram, 0xf9, 0x78);
  writeStateByte(wram, 0xfa, 0x56);
  writeStateByte(wram, 0xfb, 0x8e);
  scene.draw.graphicDepthMode = 0x8001;
  room.header.offset = 0xa000;
  room.header.bank = 0x8b;
  room.actorsEnd.offset = 0xa100;
  room.actorsEnd.bank = 0x8b;
  room.scriptList.offset = 0xa200;
  room.scriptList.bank = 0x8b;
  scene.objects.offset = 0x2345;
  scene.objects.bank = 0x7f;
  const table = servicePointers(wram);
  assert.deepEqual(
    Object.keys(SERVICE_POINTER_FIELDS).map((name) => table[name][0]),
    [
      0x2345, 0x7f, 0xa000, 0x8b, 0xa100, 0x8b, 0xa200, 0x8b, 0x1234, 0x8c, 0x4321, 0x9a, 0x5678,
      0x8e, 0xfffe, 0x8d, 0x8001,
    ],
  );
  assert.equal(room.points.address, 0x8c1234);
  assert.equal(room.sight.address, 0x8dfffe);
  assert.equal(room.scriptList.address, 0x8ba200);
  assert.equal(scene.objects.address, 0x7f2345);
  for (const at of [0x77, 0x79, 0x86, 0x88, 0x9a, 0x9d, 0x9f]) assert.equal(wram[at], 0);
  assert.equal(readStateByte(wram, 0xf6), 0x21);
  for (let at = 0xf3; at < 0xff; at++) assert.equal(wram[at], 0xee);
  assert.equal(wram[0x0d14], 0xee);
});
