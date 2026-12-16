import { STATE_LAYOUT } from '../src/state/state-layout.mjs';
import { withBases } from './state-layout-fields.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCRATCH_SLOT_FIELDS,
  detachScratchSlots,
  scratchSlots,
  scratchSlot,
  scratchSlotField,
  lowPageWord,
} from '../src/state/scratch-slots.mjs';
import {
  UNPACKING_FIELDS,
  detachUnpackingWork,
  unpackingWork,
} from '../src/state/unpacking-work.mjs';
import { unpackingState } from '../src/state/unpacking.mjs';
import { OBJECT_WORK_FIELDS, detachObjectWork } from '../src/state/object-work.mjs';
import { FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { WINDOW_TEXT_FIELDS } from '../src/state/windows-text.mjs';
import { SERVICE_POINTER_FIELDS } from '../src/state/service-pointers.mjs';
import { AUDIO_WORK_FIELDS } from '../src/state/audio-work.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SPRITE_BUFFER_FIELDS } from '../src/platform/sprite-buffer.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { velocityState } from '../src/state/velocity.mjs';
import { shootingState } from '../src/state/shooting.mjs';
import { hitState } from '../src/state/hits.mjs';
import { textDrawingState } from '../src/state/text-drawing.mjs';
import { textDecodingState } from '../src/state/text-decoding.mjs';
import { windowDrawingState } from '../src/state/window-drawing.mjs';
import { windowScreenState } from '../src/platform/window-screen-state.mjs';
import { storageContract, blankMemory, WRAM } from './state-storage-contract.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
test('scratch slots import once, own disjoint words and round-trip diagnostic snapshots', () => {
  storageContract(SCRATCH_SLOT_FIELDS, detachScratchSlots, [
    FRONTEND_FIELDS,
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    COMBAT_FIELDS,
    SPRITE_BUFFER_FIELDS,
    OBJECT_WORK_FIELDS,
  ]);
  assert.throws(() => scratchSlot(0xaf), { reason: 'scratch_slot_required' });
  assert.throws(() => scratchSlot(0xdb), { reason: 'scratch_slot_required' });
  // Grid slots owned by the object work arguments are not scratch slots.
  assert.throws(() => scratchSlot(0x11), { reason: 'scratch_slot_required' });
  assert.deepEqual(scratchSlot(0x80), { name: 'run7a', index: 2 });
  // The scene object list cursor at 77 is a service pointer (step 267).
  assert.throws(() => scratchSlot(0x77), { reason: 'scratch_slot_required' });
});

test('the live constructor installs the slot owner before services run', () => {
  const game = new LiveGame({ rom: cartridgeImage() }),
    mem = game.memory;
  velocityState(mem.wram).pointX = 0x1234;
  const { name, index } = scratchSlot(0xb4);
  assert.equal(scratchSlots(mem.wram)[name][index], 0x1234);
  assert.equal(mem.read16(WRAM + 0xb4), 0x1234);
  assert.equal(mem.wram[0xb4], 0);
});

test(`services share slot words and keep byte aliases across slot edges`, () => {
  const mem = blankMemory(),
    { wram } = mem;
  detachObjectWork(wram);
  detachScratchSlots(wram);
  const velocity = velocityState(wram),
    shooting = shootingState(mem),
    hits = hitState(mem.wram),
    drawing = textDrawingState(wram),
    decoding = textDecodingState(wram),
    windows = windowDrawingState(wram),
    screen = windowScreenState(wram);
  // The text service's words are its own (step 264), apart from the slot words; they
  // take the bytes there on their first access.
  assert.equal(drawing.wordState, 0);
  velocity.pointX = 0x4321;
  assert.equal(hits.result, 0x4321);
  assert.equal(drawing.wordState, 0);
  drawing.wordState = 0x4321;
  assert.equal(drawing.wordStateByte, 0x21);
  velocity.pointHeight = 0x2468;
  assert.equal(shooting.offsetX, 0x2468);
  assert.equal(decoding.width, 0);
  drawing.workWord = 0x2468;
  assert.equal(decoding.width, 0x2468);
  windows.tile = 0x1357;
  assert.equal(decoding.characterPair, 0x1357);
  screen.styleArgument = 0x0abc;
  assert.equal(mem.read16(WRAM + 0xd8), 0x0abc);
  // The record bank word (AD/AE) straddles the unarmed bonus slot.
  shooting.unarmedBonus = 0x9988;
  shooting.record = 0x7766;
  assert.equal(shooting.recordBank, 0x8800);
  shooting.recordBank = 0x1122;
  assert.equal(shooting.unarmedBonus, 0x9911);
  assert.equal(velocity.signHeight, 0x9911);
  // A word read across a slot's third byte joins the raw byte and the owned byte.
  mem.write8(WRAM + 0xb0, 0x55);
  velocity.halfDivisor = 0xaa66;
  assert.equal(mem.read16(WRAM + 0xb0), 0x6655);
  assert.equal(wram[0xb1], 0);
  // Object work words keep serving the velocity and shot arguments.
  velocity.objectArgument = 0x0102;
  assert.equal(shooting.actorArgument, 0x0102);
  assert.equal(hits.argument, 0x0102);
  velocity.distanceX = 0x0304;
  assert.equal(shooting.kind, 0x0304);
});

test('all low workspace bytes have one owner, including tails and split words', () => {
  const mem = blankMemory(),
    occupied = new Set();
  // The NMI callback (6E to 70) and the interrupt mask (30, step 281) belong to the
  // frontend owner, the Matrix text pointer (34 to 36) to the Matrix owner.
  const callback = {
    nmiCallback: { ...FRONTEND_FIELDS.nmiCallback, base: STATE_LAYOUT.frontend.nmiCallback },
    nmiCallbackBank: {
      ...FRONTEND_FIELDS.nmiCallbackBank,
      base: STATE_LAYOUT.frontend.nmiCallbackBank,
    },
    interruptMask: { ...FRONTEND_FIELDS.interruptMask, base: STATE_LAYOUT.frontend.interruptMask },
  };
  const textPointer = {
    textPointer: { ...MATRIX_FIELDS.textPointer, base: STATE_LAYOUT.matrix.textPointer },
    textPointerBank: {
      ...MATRIX_FIELDS.textPointerBank,
      base: STATE_LAYOUT.matrix.textPointerBank,
    },
  };
  // The scene object and room list cursors and the sound directory pointer (steps 266
  // and 267).
  const longPointers = {
    ...Object.fromEntries(
      Object.entries(withBases(SERVICE_POINTER_FIELDS)).filter(([name]) =>
        /^(room|sceneObjects)/.test(name),
      ),
    ),
    directoryOffset: {
      ...AUDIO_WORK_FIELDS.directoryOffset,
      base: STATE_LAYOUT.audio.directoryOffset,
    },
    // The text style and character (step 268).
    textStyle: { ...WINDOW_TEXT_FIELDS.textStyle, base: STATE_LAYOUT.windowsText.textStyle },
    textCharacter: {
      ...WINDOW_TEXT_FIELDS.textCharacter,
      base: STATE_LAYOUT.windowsText.textCharacter,
    },
    // The action menu's window (step 269).
    actionWindow: {
      ...WINDOW_TEXT_FIELDS.actionWindow,
      base: STATE_LAYOUT.windowsText.actionWindow,
    },
    // The text line pixels and pending bytes (step 270).
    textLinePixels: {
      ...WINDOW_TEXT_FIELDS.textLinePixels,
      base: STATE_LAYOUT.windowsText.textLinePixels,
    },
    textPendingBytes: {
      ...WINDOW_TEXT_FIELDS.textPendingBytes,
      base: STATE_LAYOUT.windowsText.textPendingBytes,
    },
  };
  for (const schema of [
    OBJECT_WORK_FIELDS,
    SCRATCH_SLOT_FIELDS,
    callback,
    textPointer,
    longPointers,
  ])
    for (const { base, count, bytes, stride = bytes } of Object.values(withBases(schema)))
      for (let i = 0; i < count; i++)
        for (let b = 0; b < bytes; b++) {
          const at = base + i * stride + b;
          assert.equal(occupied.has(at), false);
          occupied.add(at);
        }
  // 8E held the bank of the sound directory pointer, which left with the port transport
  // (docs/READABLE-GAME.md, part B rule 2); nothing reads or writes it.
  const FREED = new Set([0x8e]);
  for (let at = 0; at < 0xdb; at++) assert.ok(occupied.has(at) !== FREED.has(at), at.toString(16));
  // Descriptors created before detachment must follow the new owners.
  const split = Object.defineProperty({}, 'v', lowPageWord(mem.wram, 0x16)),
    gap = Object.defineProperty({}, 'v', scratchSlotField(mem.wram, 0xa0));
  const work = detachObjectWork(mem.wram),
    slots = detachScratchSlots(mem.wram);
  split.v = 0xabcd;
  assert.equal(slots.tail16[0], 0xcd);
  assert.equal(work.slotChange[0], 0xab);
  gap.v = 0x5678;
  assert.equal(slots.wordA0[0], 0x5678);
  assert.equal(mem.wram[0x16], 0);
  assert.equal(mem.wram[0xa0], 0);
});

test('unpacking work imports once, owns disjoint words and serves the published results', () => {
  storageContract(UNPACKING_FIELDS, detachUnpackingWork, [
    FRONTEND_FIELDS,
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    COMBAT_FIELDS,
    SPRITE_BUFFER_FIELDS,
    OBJECT_WORK_FIELDS,
    SCRATCH_SLOT_FIELDS,
  ]);
  const game = new LiveGame({ rom: cartridgeImage() }),
    mem = game.memory,
    state = unpackingState(mem.wram);
  state.publish(
    { limit: 1, cursor: 2, bitStream: 3, literal: 4, count: 5, lastRun: 6, bitsLeft: 7, bits: 8 },
    9,
    10,
    11,
  );
  assert.deepEqual(
    Object.keys(UNPACKING_FIELDS).map((name) => unpackingWork(mem.wram)[name][0]),
    [1, 9, 2, 10, 11, 3, 4, 5, 6, 0, 7, 8],
  );
  assert.equal(mem.read16(WRAM + 0xe1), 10);
  assert.equal(mem.read8(WRAM + 0xe4), 0);
  assert.equal(mem.wram[0xe1], 0);
});
