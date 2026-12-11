import test from 'node:test';
import assert from 'node:assert/strict';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { statusScreen } from '../src/game/status-screen.mjs';
import { statusDisplayState } from '../src/state/status-display.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { partyState } from '../src/state/party.mjs';
import { noticeState } from '../src/state/notices.mjs';
import { setObjectWord, detachObjectStorage } from '../src/state/objects.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom, sceneRoomState } from '../src/state/scene-room.mjs';
import { JAKE_OBJECT_NUMBER } from '../src/data/runners.mjs';
import * as W from '../src/data/wram.mjs';

const fixture = () => {
  const side = textWindowSide();
  detachWindowsText(side.mem.wram);
  detachCombat(side.mem.wram);
  detachSceneRoom(side.mem.wram);
  detachObjectStorage(side.mem.wram);
  return side;
};
// Health, karma and funds come from their named owners (step 279); a none record
// reads the byte the original's indexed access reaches.
test(`status reads named owners and shared arguments`, () => {
  const { mem } = fixture(),
    state = statusDisplayState(mem);
  setObjectWord(mem, 'record', 2, 0xffff);
  mem.write8(0x7f0001, 0xcd);
  assert.equal(state.readHealth(2), 0xcd);
  const scene = sceneRoomState(mem.wram);
  scene.karma[0] = 0x1234;
  scene.funds[0] = 0x5678;
  scene.funds[1] = 0x9a;
  assert.deepEqual([state.karma, state.fundsLow, state.fundsHigh], [0x1234, 0x5678, 0x9a]);
  assert.equal(mem.read16(W.WRAM + W.NUYEN), 0x5678);
  state.maximumMagic = 0x1234;
  assert.equal(state.list, 0x1234);
  state.opening.top = 0x9876;
  assert.equal(state.value, 0x9876);
});
test(`status captures native object before notice cleanup`, () => {
  const { mem, h, events } = fixture(),
    state = statusDisplayState(mem),
    menu = memberMenuState(mem);
  state.argument = 2;
  setObjectWord(mem, 'number', 2, JAKE_OBJECT_NUMBER);
  setObjectWord(mem, 'record', 2, 0x2e00);
  mem.write16(W.WRAM + 0x2e02, 0xab35);
  partyState(mem).lastMember = 0;
  partyState(mem).member(0).number = JAKE_OBJECT_NUMBER;
  noticeState(mem.wram).resetWindows();
  noticeState(mem.wram).slots[0].window = 0;
  menu.object = 0xffff;
  const service = events.interrupts.textWait;
  let uploads = 0;
  events.interrupts.textWait = (...args) => {
    uploads++;
    state.argument = 6;
    return service(...args);
  };
  const sequence = statusScreen(h, events);
  for (let count = 0; menu.object === 0xffff && count < 1000; count++) {
    const next = sequence.next();
    assert.equal(next.done, false);
    const action = next.value;
    if (typeof action === 'function') action();
    else action.run(action.h, action.events, action.routines);
  }
  sequence.return();
  assert.ok(uploads > 0);
  assert.equal(menu.object, 2);
  assert.equal(menu.health, 0x35);
  assert.equal(menu.runnerIndex, 0);
});
