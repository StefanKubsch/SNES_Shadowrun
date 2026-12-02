import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceWord, callerWord } from '../src/state/workspace-words.mjs';
import { detachFrontend, frontendState, FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { titleState } from '../src/state/title.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { introObjectState } from '../src/state/intro-objects.mjs';
import { blankMemory, WRAM } from './state-storage-contract.mjs';
import * as W from '../src/data/wram.mjs';

test('new workspace owners retain the caller path until late detachment', () => {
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
  const field = Object.defineProperty({}, 'v', workspaceWord(mem, at));
  field.v = 0x1234;
  assert.equal(field.v, 0x1234);
  assert.deepEqual(calls, [
    ['write', at, 0x1234],
    ['read', at],
  ]);
  const owner = detachFrontend(mem.wram);
  calls.length = 0;
  field.v = 0x1abcd;
  assert.equal(owner.padHeld[0], 0xabcd);
  owner.padHeld[0] = 0x5678;
  assert.equal(field.v, 0x5678);
  assert.deepEqual(calls, []);
  assert.equal(memory.wram[at], 0x34);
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
  // Speed straddles the scratch tail and the object-work slot-change word.
  cutscene.speed = 0xabcd;
  assert.equal(objectWork(mem.wram).slotChange[0] & 0xff, 0xab);
  assert.equal(mem.read16(WRAM + W.DP_CUTSCENE_SPEED), 0xabcd);
  cutscene.position = 0x1357;
  assert.equal(title.prologueDelay, 0x1357);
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

test('UI caller words retain bank-zero observations before detachment and hidden properties', () => {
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
  const field = Object.defineProperty({}, 'v', callerWord(mem, 0));
  field.v = 0x1234;
  assert.equal(field.v, 0x1234);
  assert.deepEqual(Object.keys(field), []);
  assert.deepEqual(calls, [
    ['write', 0, 0x1234],
    ['read', 0],
  ]);
  const owned = detachObjectWork(mem.wram);
  calls.length = 0;
  field.v = 0x1abcd;
  assert.equal(owned.kind[0], 0xabcd);
  assert.equal(field.v, 0xabcd);
  assert.deepEqual(calls, []);
  assert.equal(memory.wram[0], 0x34);
});
