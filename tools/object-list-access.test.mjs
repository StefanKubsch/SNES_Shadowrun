import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setUploadRecordWord,
  transferBuffers,
  uploadRecordWord,
} from '../src/platform/transfer-buffers.mjs';
import { frameRequests } from '../src/platform/frame-requests.mjs';
import { animationState } from '../src/state/animation.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { objectLifecycleState } from '../src/state/object-lifecycle.mjs';
import * as W from './original-wram.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { readStateByte } from '../src/state/objects.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { detachMatrix, matrixState } from '../src/state/matrix.mjs';
import { spritePassState } from '../src/state/sprite-pass.mjs';
import { movingGridState } from '../src/state/moving-grid.mjs';
import { gloveState } from '../src/state/glove.mjs';
import { objectSpriteState } from '../src/state/object-sprites.mjs';
import { titleState } from '../src/state/title.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import {
  drawEntryInLowMirror,
  objectDrawList,
  objectListWordField,
  objectTileChain,
  tileEntryInLowMirror,
} from '../src/state/object-lists.mjs';

test('cached draw views and upload records share late-detached owners and stop at odd records', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    animation = animationState(mem.wram),
    sprites = spritePassState(mem.wram),
    next = objectListWordField(mem.wram, W.TILE_SLOT_NEXT);
  detachMatrix(mem.wram);
  detachObjectWork(mem.wram);
  animation.drawIndex = 12;
  assert.equal(sprites.lastIndex, 12);
  frameRequests(mem.wram).jobs[0] = 3;
  assert.equal(animation.jobs, 3);
  assert.equal(sprites.jobs, 3);
  objectWork(mem.wram).uploadIndex[0] = 4;
  assert.equal(animation.uploadIndex, 4);
  assert.equal(objectWork(mem.wram).uploadIndex[0], 4);
  animation.writeNext(0, 0x4567);
  assert.equal(next.get(), 0x4567);
  assert.equal(matrixState(mem.wram).personaXTail[0], 0x4567);
  for (const [list, value] of [
    ['sources', 0x1234],
    ['addresses', 0x56],
  ]) {
    setUploadRecordWord(mem.wram, list, 0, value);
    assert.equal(uploadRecordWord(mem.wram, list, 0), value);
  }
  assert.equal(transferBuffers(mem.wram).uploadSourcesHead[0], 0x1234);
  // An odd record offset (unreachable: the empty index is FFFE) stops the task.
  assert.throws(() => setUploadRecordWord(mem.wram, 'sources', 1, 0xabcd), {
    reason: 'state_index_open',
  });
  assert.throws(() => uploadRecordWord(mem.wram, 'sources', 1), { reason: 'state_index_open' });
  for (const at of [
    W.DRAW_LIST_INDEX,
    W.NMI_JOB_LISTS,
    W.TILE_SLOT_NEXT,
    W.DP_PICTURE_UPLOAD_INDEX,
    W.PICTURE_UPLOAD_SOURCES,
    W.PICTURE_UPLOAD_BANKS,
    W.PICTURE_UPLOAD_SLOTS,
  ])
    assert.equal(mem.wram[at], 0);
});

test('object lists retain captured byte-read banks, live word banks and store widths', () => {
  const calls = [],
    wram = new Uint8Array(0x20000);
  const services = { dataBank: 0xff };
  const mem = {
    wram,
    read8(at) {
      calls.push(['byte', at]);
      services.dataBank = 0x7e;
      return at & 1 ? 0x12 : 0x34;
    },
    write16: (at, value) => calls.push(['creation', at, value]),
    read16: () => assert.fail('lifecycle must use the accessor memory'),
  };
  services.mem = {
    wram,
    read16: (at) => {
      calls.push(['word', at]);
      return 0x5678;
    },
    write16: (at, value) => calls.push(['lifecycle', at, value]),
  };
  // Bank FF: the word leaves work RAM (ROM, then a carry to 00:0000), two bus bytes.
  const offset = 0xffff - W.DRAW_LIST;
  assert.equal(animationState(wram).readDrawObject(mem, services, offset), 0x3412);
  assert.deepEqual(calls.splice(0), [
    ['byte', 0xffffff],
    ['byte', 0],
  ]);
  // Bank 7E: 7E:FFFF and 7F:0000 are consecutive work RAM bytes, the named word there.
  objectCreationState(wram).writeDrawObject(mem, services, offset, 0x12345);
  const lifecycle = objectLifecycleState(mem, services);
  assert.equal(lifecycle.readDraw(offset), 0x2345);
  assert.deepEqual([readStateByte(wram, 0xffff), readStateByte(wram, 0x10000)], [0x45, 0x23]);
  // Bank 7F: the word wraps from 7F:FFFF to 00:0000, so it stays a bus access.
  services.dataBank = 0x7f;
  lifecycle.writeDraw(offset, 0x12345);
  assert.deepEqual(calls, [['lifecycle', 0x7fffff, 0x2345]]);
});

test(`object list consumers share live indices and retain distinct guards`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachMatrix(mem.wram);
  const sprite = spritePassState(mem.wram),
    motion = movingGridState(mem.wram),
    glove = gloveState(mem.wram),
    animation = animationState(mem.wram);
  sprite.lastIndex = 0x1234;
  assert.deepEqual(
    [motion.lastIndex, glove.drawIndex, animation.drawIndex],
    [0x1234, 0x1234, 0x1234],
  );
  matrixState(mem.wram).speedXTail[0] = 0x5678;
  assert.equal(glove.drawIndex, 0x5678);
  assert.equal(mem.wram[W.DRAW_LIST_INDEX], 0);
  sprite.writeObject(0, 0x4321);
  assert.equal(motion.readObject(0), 0x4321);
  assert.equal(glove.drawObject(0), 0x4321);
  const last = 0x2000 - W.DRAW_LIST - 2;
  sprite.writeObject(last, 0x8765);
  assert.equal(sprite.readObject(last), 0x8765);
  assert.throws(() => sprite.readObject(last, 1), {
    reason: 'object_slot_required',
    base: W.DRAW_LIST + 1,
    index: last,
  });
  assert.throws(() => glove.drawObject(last + 1), {
    reason: 'draw_list_required',
    index: last + 1,
  });
  assert.throws(() => motion.readObject(last + 1, true), {
    reason: 'object_slot_required',
    base: W.DRAW_LIST,
    index: last + 1,
  });
  mem.write16(W.WRAM + W.DRAW_LIST + last + 1, 0xabcd);
  assert.equal(motion.readObject(last + 1), 0xabcd);
  animation.freeCount = 0x3456;
  assert.equal(titleState(mem.wram).tileSlots, 0x3456);
  assert.equal(cutsceneState(mem.wram).tileSlots, 0x3456);
  const tile = 0x2000 - W.TILE_SLOT_NEXT - 2;
  animation.writeNext(tile, 0x9876);
  assert.equal(animation.readNext(tile), 0x9876);
  assert.equal(objectSpriteState(mem).nextTile(tile), 0x76);
  assert.throws(() => animation.readNext(tile + 1), {
    reason: 'object_slot_required',
    field: W.TILE_SLOT_NEXT,
    index: tile + 1,
  });
  // The byte-only sprite read keeps the same whole-word guard.
  assert.throws(() => objectSpriteState(mem).nextTile(tile + 1), {
    reason: 'object_slot_required',
    field: W.TILE_SLOT_NEXT,
    index: tile + 1,
  });
});

test('the draw list owner is shared by every consumer and keeps both access paths', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachMatrix(mem.wram);
  const list = objectDrawList(mem.wram);
  assert.equal(objectDrawList(mem.wram), list);
  list.lastIndex = 6;
  assert.equal(spritePassState(mem.wram).lastIndex, 6);
  assert.equal(gloveState(mem.wram).drawIndex, 6);
  list.write(4, 0x1357);
  assert.equal(spritePassState(mem.wram).readObject(4), 0x1357);
  assert.equal(list.read(2, 2), 0x1357);
  // An odd entry (a damaged index) joins the neighbouring entries' bytes on their owner.
  list.write(2, 0);
  assert.equal(list.read(3), 0x5700);
  list.write(3, 0xabcd);
  assert.equal(list.read(2), 0xcd00);
  assert.equal(list.read(4), 0x13ab);
  assert.equal(matrixState(mem.wram).speedXTail[3], 0x13ab);
  const last = 0x2000 - W.DRAW_LIST - 2;
  assert.equal(drawEntryInLowMirror(last), true);
  assert.equal(drawEntryInLowMirror(last + 1), false);
  assert.equal(drawEntryInLowMirror(last, 1), false);
  assert.equal(tileEntryInLowMirror(W.TILE_SLOT_NEXT, 0x2000 - W.TILE_SLOT_NEXT - 2), true);
  assert.equal(tileEntryInLowMirror(W.TILE_SLOT_NEXT, 0x2000 - W.TILE_SLOT_NEXT - 1), false);
  // Bank methods address the caller's data bank at each access and wrap in 24 bits: a
  // word in work RAM (the low mirror of bank 80, or the wrap to 00:0000) is the named
  // word there, any other word stays a bus access.
  const calls = [],
    services = { dataBank: 0x80 },
    bus = {
      wram: mem.wram,
      read16: (at) => (calls.push(['read', at]), 0x2468),
      write16: (at, value) => calls.push(['write', at, value]),
    };
  assert.equal(list.readBank(bus, services, 4), 0x13ab);
  services.dataBank = 0xff;
  list.writeBank(bus, services, 0x10000 - W.DRAW_LIST, 0x55);
  assert.equal(objectWork(mem.wram).kind[0], 0x55);
  assert.equal(objectTileChain.readBank(bus, services, 4), 0x2468);
  objectTileChain.writeBank(bus, services, 6, 0x66);
  assert.deepEqual(calls, [
    ['read', 0xff0000 + W.TILE_SLOT_NEXT + 4],
    ['write', 0xff0000 + W.TILE_SLOT_NEXT + 6, 0x66],
  ]);
});
