import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { learnedSpellState } from '../src/state/learned-spells.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { spellNameText, spellWidthText } from '../src/content/texts.mjs';
import { actionMenuState } from '../src/state/action-menu.mjs';
import { navigationState } from '../src/state/menu.mjs';
import { windowState } from '../src/state/windows.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`menu state shares drawing/input and rereads live member buffers (${detached ? 'live' : 'fixture'})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      a = { mem, dataBank: 0x80 },
      state = navigationState(a),
      window = windowState(mem, 2);
    state.selection = 6;
    window.columns = 12;
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
      detachFrontend(mem.wram);
    }
    assert.equal(navigationState(a), state);
    mem.write16(W.WRAM + W.MENU_SELECTION, 10);
    assert.equal(state.selection, 10);
    mem.write16(W.WRAM + W.PAD_PRESSED, 0x8040);
    assert.equal(state.pressed, 0x8040);
    window.rows = 7;
    assert.equal(mem.read16(W.WRAM + W.WINDOW_ROWS + 2), 7);
    state.configure({
      window: 2,
      column: 1,
      row: 0,
      visibleRows: 5,
      items: [0x7110, 0x7113],
      values: [0, 9],
    });
    assert.equal(state.textAt(2), 0x7113);
    assert.equal(state.valueAt(2), 9);
    // The data bank belongs to the caller and may change after the view is cached.
    mem.write16(W.WRAM + 0x10182, 37);
    a.dataBank = 0x7f;
    assert.equal(state.valueAt(2), 37);
    a.dataBank = 0x80;
    const member = memberMenuState(mem);
    member.inventoryRow(0).text = 0x707f;
    member.inventoryRow(0).count = 3;
    state.configure({
      window: 2,
      column: 1,
      row: 0,
      visibleRows: 5,
      items: [1],
      values: [1],
      storage: 'member',
    });
    assert.equal(state.textAt(0), 0x707f);
    assert.equal(state.valueAt(0), 3);
    // Rendering and long inventories can mutate these rows after configuration.
    member.inventoryRow(0).text = 0x7113;
    assert.equal(state.textAt(0), 0x7113);
    mem.write16Bank0(W.DP_LIST_TOKENS, 0xffff);
    mem.write8(W.DP_LIST_TOKEN_BANK, 0x7e);
    mem.write8(W.WRAM + 0xffff, 0x37);
    mem.write8(W.WRAM + 0x10000, 0xa5);
    assert.equal(state.textAt(0), 0xa537);
  });
}

for (const detached of [false, true])
  test(`action rows retain override, overflow and live menu aliases (${detached ? 'live' : 'fixture'})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      a = { mem, dataBank: 0x80 },
      actions = actionMenuState(mem),
      navigation = navigationState(a);
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
    }
    actions.row(0).text = 0x70d9;
    actions.row(0).hotkey = 0x20;
    actions.row(7).flag = 0x610;
    assert.equal(actions.override, 0x610);
    actions.override = 0x80;
    assert.equal(actions.row(7).flag, 0x80);
    assert.equal(actions.row(0x8007), actions.row(7));
    // The first name after the name column aliases the first hotkey.
    actions.row(12).text = 0x4567;
    assert.equal(actions.row(0).hotkey, 0x4567);
    actions.windows.windowArgument = 2;
    actions.configureChoice(a, 1, 8);
    assert.equal(navigation.textAt(0), 0x70d9);
    assert.equal(navigation.valueAt(0), 0x4567, 'configuration must not rewrite hotkeys');
    assert.equal(actions.row(7).flag, 0x80, 'configuration must not rewrite flags');
    mem.write16(W.WRAM + W.ACTION_MENU_NAMES + 2, 0x707d);
    assert.equal(navigation.textAt(2), 0x707d);
  });

for (const detached of [false, true])
  test(`learned-spell list and menu names keep distinct bank aliases (${detached ? 'live' : 'fixture'})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      a = { mem, dataBank: 0x80 },
      state = learnedSpellState(mem),
      navigation = navigationState(a);
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
      detachSceneRoom(mem.wram);
    }
    mem.write16(W.WRAM + W.SPELL_LIST, 0x1234);
    mem.write16(W.WRAM + W.SPELL_LIST + 0xffff, 0x5678);
    assert.equal(state.readSpell(0), 0x1234);
    assert.equal(state.readSpell(0xffff), 0x5678, 'learned-list reads cross into full storage');
    state.header = 0x1234;
    state.writeName(0, 0x5678);
    state.writeName(0xffff, 0xabcd);
    assert.equal(state.header, 0xcd34, 'name writes carry into the low mirror');
    state.window = 0x34;
    state.windows.windowArgument = 2;
    mem.write16Bank0(W.DP_LIST_VALUES, 0x4321);
    state.configureChoice(a, 1, 5);
    assert.equal(navigation.textAt(0), 0xcd34);
    assert.equal(navigation.textAt(2), 0x56ab);
    assert.equal(
      mem.read16Bank0(W.DP_LIST_VALUES),
      0x4321,
      'plain spell menus retain the value pointer',
    );
    assert.equal(state.window, 0x34, 'the saved window is only set by opening a spell menu');
  });

test('spell name lookup wraps its word index while width fitting retains the carry', () => {
  const addresses = [],
    mem = {
      read16(at) {
        addresses.push(at);
        return 0;
      },
    };
  spellNameText(mem, 0x8000);
  spellWidthText(mem, 0x8000);
  assert.deepEqual(addresses, [0x80d9b8, 0x81d9b8]);
});
