import test from 'node:test';
import assert from 'node:assert/strict';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { partyStatus } from '../src/game/party-status.mjs';
import { partyDisplayState } from '../src/state/party-display.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { partyState } from '../src/state/party.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { noticeState } from '../src/state/notices.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  for (const mode of ['party', 'leader', 'wrapped cursor'])
    test(`party display keeps live maximum and member cursor (${detached}, ${mode})`, () => {
      const { mem, h, events, put } = textWindowSide();
      if (detached) {
        detachWindowsText(mem.wram);
        detachCombat(mem.wram);
        detachSceneRoom(mem.wram);
        detachObjectStorage(mem.wram);
      }
      const state = partyDisplayState(mem),
        party = partyState(mem),
        menu = memberMenuState(mem);
      put(W.WINDOW_ACTIVE, 0xffff);
      put(W.GLOVE_TARGET_TAG, 0xffff);
      noticeState(mem).resetWindows();
      party.lastMember = 1;
      party.leaderOnly = mode === 'leader' ? 1 : 0;
      for (let i = 0; i < 2; i++) {
        party.member(i).slot = i * 2;
        party.member(i).number = runnerContent(mem)[i].object;
        setObjectWord(mem, 'record', i * 2, 0x3300 + i * 5);
        mem.write8(W.WRAM + 0x3302 + i * 5, 12 + i);
      }
      jakeState(mem).magic = 2;
      jakeState(mem).maxHealth = 30;
      runnerState(mem, 0).magicPoints = 7;
      const texts = [];
      function* render() {
        yield () => {
          const bytes = [];
          for (let i = 0; state.text.readTextByte(i); i++) bytes.push(state.text.readTextByte(i));
          texts.push(String.fromCharCode(...bytes));
          if (texts.length === 2) state.maximumMagic = 99;
          if (mode === 'wrapped cursor' && texts.length === 8) state.member = 0xfffe;
        };
      }
      const service = events.interrupts.textWait;
      events.interrupts.textWait = (...args) => {
        if (args[3] !== 0x81b0a9) return service(...args);
        put(W.PAD_PREVIOUS, 0);
        put(W.PAD_HELD, W.PAD_B);
        put(W.RANDOM_STATE, mem.read16(W.RANDOM_STATE) + 1);
        return true;
      };
      const runner = new SequenceRunner(partyStatus(h, events, render));
      runner.run(20000);
      assert.equal(runner.done, true);
      assert.equal(texts.length, mode === 'party' ? 15 : 8);
      assert.deepEqual([texts[2], texts[4], texts[5], texts[7]], ['12', '30', '7', '99']);
      assert.equal(menu.runnerIndex, mode === 'party' ? 1 : 0);
      assert.equal(mem.read16(W.WINDOW_ACTIVE), 0xffff);
      setObjectWord(mem, 'record', 0, 0xffff);
      mem.write8(0x7f0001, 0x45);
      const read = mem.read16.bind(mem);
      mem.read16 = (at) => {
        assert.notEqual(at, 0x7f0001, 'party health stays a raw byte read');
        return read(at);
      };
      assert.equal(state.readHealth(0), 0x45);
    });
