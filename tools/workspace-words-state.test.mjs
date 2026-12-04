import test from 'node:test';
import assert from 'node:assert/strict';
import {
  workspaceWord,
  callerWord,
  workspaceByte,
  observeOwnerResolution,
} from '../src/state/workspace-words.mjs';
import { detachFrontend, frontendState, FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { titleState } from '../src/state/title.mjs';
import { FRONTEND_PHASE_WORDS, frontendPhaseTable } from '../src/state/frontend-phase.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { introObjectState } from '../src/state/intro-objects.mjs';
import { blankMemory, WRAM } from './state-storage-contract.mjs';
import * as W from '../src/data/wram.mjs';

test('workspace words reach a resident owner without the caller path', () => {
  const memory = blankMemory(),
    calls = [];
  const mem = {
    wram: memory.wram,
    read16Bank0(at) {
      calls.push(['read', at]);
      return memory.read16Bank0(at);
    },
    write16Bank0(at, value) {
      calls.push(['write', at, value]);
      memory.write16Bank0(at, value);
    },
  };
  const at = FRONTEND_FIELDS.padHeld.base;
  const field = Object.defineProperty({}, 'v', workspaceWord(mem.wram, at));
  const owner = frontendState(mem.wram);
  field.v = 0x1abcd;
  assert.equal(owner.padHeld[0], 0xabcd);
  owner.padHeld[0] = 0x5678;
  assert.equal(field.v, 0x5678);
  assert.deepEqual(calls, []);
  assert.equal(memory.wram[at], 0);
});

test('frontend records share detached object and split motion fields after late installation', () => {
  const mem = blankMemory(),
    title = titleState(mem.wram),
    cutscene = cutsceneState(mem.wram),
    intro = introObjectState(mem.wram);
  detachFrontend(mem.wram);
  detachObjectStorage(mem.wram);
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  title.held = 0x9876;
  assert.equal(cutscene.held, 0x9876);
  assert.equal(intro.held, 0x9876);
  assert.equal(frontendState(mem.wram).padHeld[0], 0x9876);
  // Phase words on bytes that keep frame state stay shared (step 281): the cutscene
  // speed at 16 reaches the low byte of the object-work slot-change word at 17. Words
  // on scratch bytes are the phases' own, and names of different phases keep sharing
  // their word.
  cutscene.speed = 0xabcd;
  assert.equal(objectWork(mem.wram).slotChange[0] & 0xff, 0xab);
  cutscene.speedTarget = 0x4321;
  assert.equal(frontendPhaseTable(mem.wram)[FRONTEND_PHASE_WORDS.cutscene.speedTarget], 0x4321);
  cutscene.position = 0x1357;
  assert.equal(title.prologueDelay, 0x1357);
  assert.equal(title.speed, 0x1357);
  cutscene.scrollLow = 0x22;
  cutscene.scrollHigh = 0x11;
  assert.equal(cutscene.scrollY, 0x1122);
  intro.near.slot(0).animation = 0x2468;
  assert.equal(objectTable(mem.wram).frameCount.at(-1), 0x2468);
  assert.equal(mem.wram[W.INTRO_NEAR_ANIMATIONS], 0);
  intro.frame = 0x369c;
  assert.equal(
    objectTable(mem.wram).direction[(W.FRONTEND_FRAME_COUNTER - W.OBJECT_DIRECTION) / 2],
    0x369c,
  );
  assert.equal(mem.wram[W.FRONTEND_FRAME_COUNTER], 0);
});

test('UI caller words reach the resident owner without the bank-zero path and stay hidden', () => {
  const memory = blankMemory(),
    calls = [];
  const mem = {
    wram: memory.wram,
    read16Bank0(at) {
      calls.push(['read', at]);
      return memory.read16Bank0(at);
    },
    write16Bank0(at, value) {
      calls.push(['write', at, value]);
      memory.write16Bank0(at, value);
    },
    read16() {
      return assert.fail('caller word must retain its bank-zero fixture path');
    },
  };
  const field = Object.defineProperty({}, 'v', callerWord(mem.wram, 0));
  assert.deepEqual(Object.keys(field), []);
  const owned = objectWork(mem.wram);
  field.v = 0x1abcd;
  assert.equal(owned.kind[0], 0xabcd);
  assert.equal(field.v, 0xabcd);
  assert.deepEqual(calls, []);
  assert.equal(memory.wram[0], 0);
});

test('byte owner views preserve word halves and strided slot tails in resident owners', () => {
  const mem = blankMemory(),
    { wram } = mem;
  mem.write16(WRAM + 2, 0x1234);
  mem.write16(WRAM + 0x0e, 0x5678);
  const low = workspaceByte(wram, 2),
    high = workspaceByte(wram, 3),
    slotHigh = workspaceByte(wram, 0x0f),
    tail = workspaceByte(wram, 0x10);
  detachObjectWork(wram);
  detachScratchSlots(wram);
  high.set(0x1ab);
  low.set(0x1cd);
  assert.equal(objectWork(wram).x[0], 0xabcd);
  assert.equal(high.get(), 0xab);
  assert.equal(low.get(), 0xcd);
  slotHigh.set(0x99);
  tail.set(0x1ef);
  assert.equal(mem.read16(WRAM + 0x0e), 0x9978);
  assert.equal(mem.read8(WRAM + 0x10), 0xef);
  for (const at of [2, 3, 0x0f, 0x10]) assert.equal(wram[at], 0);
  const unowned = workspaceByte(wram, 0x1ffff);
  unowned.set(0x142);
  assert.equal(unowned.get(), 0x42);
  assert.equal(wram[0x1ffff], 0x42);
});

test('the owner resolution observer reports owner fields named by address only', () => {
  const { wram } = blankMemory(),
    seen = [];
  const stop = observeOwnerResolution((name, at) => seen.push([name, at]));
  try {
    workspaceWord(wram, W.PAD_HELD);
    workspaceByte(wram, W.PAD_HELD + 1);
    workspaceWord(wram, 0x47);
    workspaceWord(wram, W.DP_LIST_TOKENS);
  } finally {
    stop();
  }
  workspaceWord(wram, W.PAD_HELD);
  assert.deepEqual(seen, [
    ['padHeld', W.PAD_HELD],
    ['padHeld', W.PAD_HELD + 1],
  ]);
});
