import test from 'node:test';
import assert from 'node:assert/strict';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { equipmentRows } from '../src/game/equipment-window.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { statusDisplayState } from '../src/state/status-display.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`equipment captures rows and rereads the leader (${detached})`, () => {
    const { mem, h, events } = textWindowSide();
    if (detached) {
      detachWindowsText(mem.wram);
      detachCombat(mem.wram);
      detachSceneRoom(mem.wram);
    }
    const menu = memberMenuState(mem),
      state = statusDisplayState(mem);
    mem.write16(W.WRAM + W.SELECTED_SPELL_NAME, 0x1234);
    const spellRead = mem.read16.bind(mem);
    mem.read16 = (at) => {
      assert.notEqual(at, W.WRAM + W.SELECTED_SPELL_NAME, 'spell text keeps raw workspace access');
      return spellRead(at);
    };
    assert.equal(state.spellName, 0x1234);
    menu.runnerIndex = 0;
    menu.object = 2;
    menu.window = 0;
    menu.equipment.armour.object = 0xffff;
    menu.equipment.weapon.object = 0xffff;
    menu.equipment.armour.rating = 255;
    jakeState(mem).dermalArmour = 1;
    const read = mem.read16.bind(mem);
    let leaders = 0;
    mem.read16 = (at) => (at === 0x800000 + W.PLAYER_OBJECT ? (++leaders === 1 ? 4 : 2) : read(at));
    const texts = [];
    function* render() {
      yield () => {
        const bytes = [];
        for (let i = 0; state.text.readTextByte(i); i++) bytes.push(state.text.readTextByte(i));
        texts.push(String.fromCharCode(...bytes));
        menu.equipment.armour.rating = 42;
      };
    }
    const runner = new SequenceRunner(equipmentRows(h, events, render));
    runner.run(20000);
    assert.equal(runner.done, true);
    assert.equal(leaders, 2);
    assert.ok(texts.includes('1'), JSON.stringify(texts));
    assert.equal(menu.equipment.armour.rating, 42);
    assert.equal(statusDisplayState(mem), state);
  });
