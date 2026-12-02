import test from 'node:test';
import assert from 'node:assert/strict';
import { dialogState } from '../src/state/dialog.mjs';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { detachWindowsText, windowsText } from '../src/state/windows-text.mjs';
import { detachFrontend, frontendState } from '../src/state/frontend.mjs';
import { detachSceneRoom, sceneRoomState } from '../src/state/scene-room.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import * as W from '../src/data/wram.mjs';

const detach = (wram) => {
  detachObjectWork(wram);
  detachScratchSlots(wram);
  detachWindowsText(wram);
  detachFrontend(wram);
  detachSceneRoom(wram);
};

test('dialog views share named owners after late detachment and retain storage lifetimes', () => {
  const mem = blankMemory(),
    first = mem.wram,
    dialog = dialogState(mem);
  detach(first);
  dialog.textWindow = 0x1234;
  dialog.menuWindow = 0x5678;
  dialog.partner = 0x9abc;
  dialog.recordFlags = 0x1abcd;
  dialog.endWord = 0xffff;
  assert.equal(objectWork(first).tileCount[0], 0x1234);
  assert.equal(objectWork(first).slotChange[0], 0x5678);
  assert.equal(windowsText(first).dialogFlags[0], 0xabcd);
  assert.equal(windowsText(first).dialogEnd[0], 0xffff);
  assert.equal(dialog.ended, true);
  assert.equal(dialogState(mem).partner, 0x9abc);
  windowsText(first).memberPortrait[0] = 0x4f;
  assert.equal(dialog.memberPortrait, 0x4f);
  frontendState(first).options[0] = W.OPTION_MUSIC;
  assert.equal(dialog.musicOption, true);
  assert.equal(first[0x14], 0);
  assert.equal(first[W.DIALOG_RECORD_FLAGS], 0);
  mem.wram = new Uint8Array(first.length);
  detach(mem.wram);
  const later = dialogState(mem);
  later.partner = 0x2468;
  later.recordFlags = 0x1357;
  assert.equal(dialog.partner, 0x9abc);
  assert.equal(dialog.recordFlags, 0xabcd);
  assert.equal(later.partner, 0x2468);
  assert.equal(later.ended, false);
  // Portrait selection intentionally uses the service's current memory.
  sceneRoomState(mem.wram).leaderFlags[0] = 1;
  assert.equal(dialog.jakeAlternate, true);
  assert.equal(later.jakeAlternate, true);
  dialog.endWord = 0;
  assert.equal(dialog.ended, false);
  assert.equal(windowsText(first).dialogEnd[0], 0);
});
