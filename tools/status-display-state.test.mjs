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
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { JAKE_OBJECT_NUMBER } from '../src/data/runners.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const side = textWindowSide();
    if (detached) {
      detachWindowsText(side.mem.wram);
      detachCombat(side.mem.wram);
      detachSceneRoom(side.mem.wram);
      detachObjectStorage(side.mem.wram);
    }
    return side;
  };
  test(`status retains word bus reads and shared arguments (${detached})`, () => {
    const { mem } = fixture(),
      state = statusDisplayState(mem);
    setObjectWord(mem, 'record', 2, 0xffff);
    const read = mem.read16.bind(mem),
      reads = [];
    mem.read16 = (at) => {
      reads.push(at);
      return at === 0x7f0001 ? 0xabcd : read(at);
    };
    assert.equal(state.readHealth(2), 0xcd);
    void state.karma;
    void state.fundsLow;
    void state.fundsHigh;
    assert.deepEqual(reads.slice(-4), [
      0x7f0001,
      W.WRAM + W.KARMA,
      W.WRAM + W.NUYEN,
      W.WRAM + W.NUYEN + 2,
    ]);
    state.maximumMagic = 0x1234;
    assert.equal(state.list, 0x1234);
    state.opening.top = 0x9876;
    assert.equal(state.value, 0x9876);
  });
  test(`status captures native object before notice cleanup (${detached})`, () => {
    const { mem, h, events } = fixture(),
      state = statusDisplayState(mem),
      menu = memberMenuState(mem);
    state.argument = 2;
    setObjectWord(mem, 'number', 2, JAKE_OBJECT_NUMBER);
    setObjectWord(mem, 'record', 2, 0x2e00);
    mem.write16(W.WRAM + 0x2e02, 0xab35);
    partyState(mem).lastMember = 0;
    partyState(mem).member(0).number = JAKE_OBJECT_NUMBER;
    noticeState(mem).resetWindows();
    noticeState(mem).slots[0].window = 0;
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
}
