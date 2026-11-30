import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { karmaMenuState } from '../src/state/karma-menu.mjs';
import { memberMenuContent } from '../src/content/member-menus.mjs';
import { buildKarmaChoices, buyStep, karmaLine, karmaMenu } from '../src/game/karma-menu.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { KARMA_LISTS } from './karma-source-layout.mjs';
import * as W from '../src/data/wram.mjs';
import { textWindowSide } from './text-window-caller-harness.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { setObjectWord } from '../src/state/objects.mjs';
import { partyState } from '../src/state/party.mjs';
import { actorRecordState } from '../src/state/actor-records.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { noticeState } from '../src/state/notices.mjs';
import { JAKE_OBJECT_NUMBER } from '../src/data/runners.mjs';

for (const detached of [false, true]) {
  test(`karma display rereads the balance after its label (${detached})`, () => {
    const { mem, h, events } = textWindowSide();
    if (detached) {
      detachSceneRoom(mem.wram);
      detachWindowsText(mem.wram);
    }
    const state = karmaMenuState(mem),
      texts = [];
    state.balanceWindow = 0;
    state.balance = 8;
    function* render() {
      yield () => {
        const bytes = [];
        for (let i = 0; state.text.readTextByte(i); i++) bytes.push(state.text.readTextByte(i));
        texts.push(String.fromCharCode(...bytes));
        state.balance = 80;
      };
    }
    const runner = new SequenceRunner(karmaLine(h, events, render));
    runner.run(20000);
    assert.equal(runner.done, true);
    assert.equal(texts[1], '10');
  });
  test(`karma menu cancellation refills resources with a fresh player argument (${detached})`, () => {
    const { mem, h, events, put, render } = textWindowSide();
    if (detached) {
      detachSceneRoom(mem.wram);
      detachWindowsText(mem.wram);
      detachCombat(mem.wram);
    }
    const state = karmaMenuState(mem),
      health = actorRecordState(mem, 0x33dc),
      jake = jakeState(mem);
    state.player = 0;
    jake.body = 3;
    jake.maxHealth = 30;
    jake.magic = 2;
    health.count = 5;
    partyState(mem).lastMember = 0;
    partyState(mem).member(0).number = JAKE_OBJECT_NUMBER;
    for (const slot of [0, 2]) {
      setObjectWord(mem, 'record', slot, 0x33dc);
      setObjectWord(mem, 'number', slot, JAKE_OBJECT_NUMBER);
    }
    put(W.WINDOW_ACTIVE, 0xffff);
    put(W.GLOVE_TARGET_TAG, 0xffff);
    put(W.PAD_PREVIOUS, 0);
    noticeState(mem).resetWindows();
    const service = events.interrupts.textWait;
    let changed = false;
    events.interrupts.textWait = (...args) => {
      if (args[3] === 0x81b0a9) {
        put(W.PAD_HELD, W.PAD_B);
        put(W.RANDOM_STATE, mem.read16(W.RANDOM_STATE) + 1);
        return true;
      }
      if (health.count === 30) {
        changed = true;
        state.player = 2;
      }
      return service(...args);
    };
    const runner = new SequenceRunner(karmaMenu(h, events, render));
    runner.run(20000);
    assert.equal(runner.done, true);
    assert.equal(health.count, 30);
    assert.equal(changed, true);
    assert.equal(state.text.windowArgument, 2);
    assert.equal(runnerState(mem, 0).magicPoints, 20);
    assert.equal(mem.read16(W.WINDOW_ACTIVE), 0xffff);
  });
  const memory = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(mem.wram);
      detachWindowsText(mem.wram);
    }
    return mem;
  };
  test(`every named upgrade matches the original stat, label and limit (${detached ? 'live' : 'fixture'})`, () => {
    const mem = memory(),
      state = karmaMenuState(mem),
      content = memberMenuContent(mem);
    for (let index = 0; index < 18; index++) mem.write8(W.WRAM + W.JAKE_BODY + index, index + 1);
    const categories = { attributes: 0x80f0f3, skills: 0x80f054, spells: 0x80f1b5 };
    for (const [category, entry] of Object.entries(categories)) {
      const source = KARMA_LISTS[entry];
      for (const [index, upgrade] of content.karma[category].upgrades.entries()) {
        const pointer = mem.read16(0x800000 + source.pointers + index * 2);
        assert.equal(state.value(upgrade), mem.read8(W.WRAM + pointer), upgrade.field);
        assert.equal(upgrade.limit, mem.read16(0x800000 + source.limits + index * 2));
        assert.equal(upgrade.text, mem.read16(0x800000 + source.names + index * 2));
      }
    }
  });
  test(`karma failure is atomic and the UI keeps locked/limited values hidden (${detached ? 'live' : 'fixture'})`, () => {
    const mem = memory(),
      state = karmaMenuState(mem),
      jake = jakeState(mem),
      body = memberMenuContent(mem).karma.attributes.upgrades[0];
    jake.body = 3;
    jake.maxHealth = 30;
    state.balance = 23;
    assert.equal(state.buy(body), false);
    assert.equal(state.balance, 23);
    assert.equal(jake.body, 3);
    state.balance = 24;
    const purchase = buyStep({ a: { mem } }, {}, body);
    purchase.next().value();
    assert.deepEqual(purchase.next(), { done: true, value: true });
    assert.equal(state.balance, 0);
    assert.equal(jake.body, 4);
    jake.strength = 6;
    jake.magic = 0;
    jake.charisma = 2;
    state.previousRowCount = -1;
    state.selectedRow = 5;
    const rows = buildKarmaChoices(mem, 'attributes');
    assert.equal(rows.length, 3);
    assert.equal(rows[1].sourceIndex, 0);
    assert.equal(rows[2].sourceIndex, 3);
    assert.equal(mem.read16(W.WRAM + W.KARMA_ROW_INDICES + 2), 6);
    assert.equal(state.selectedRow, 0);
    state.selectedRow = 2;
    buildKarmaChoices(mem, 'attributes');
    assert.equal(state.selectedRow, 2);
    // The text cursor is independent; only an actual row-count change resets selection.
    mem.write16Bank0(W.DP_CURSOR_ROW, 1);
    buildKarmaChoices(mem, 'attributes');
    assert.equal(state.selectedRow, 2);
    jake.body = 20;
    buildKarmaChoices(mem, 'attributes');
    assert.equal(state.selectedRow, 0);
  });
}
