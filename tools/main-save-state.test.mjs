import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { mainMenuState, saveDiagnosticsState } from '../src/state/main-menu.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { mainMenuSequence, saveMenu } from '../src/game/main-menu.mjs';
import { saveGame, saveSlotValid } from '../src/game/save-slots.mjs';
import { inspectSaveSlot } from '../src/storage/srm.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { textWindowSide } from './text-window-caller-harness.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`save diagnostics retain adjacent high bytes and notify unchanged saves (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, new Uint8Array(0x4000), cartridge.present);
    if (detached) {
      detachWindowsText(mem.wram);
      detachSceneRoom(mem.wram);
    }
    const diagnostics = saveDiagnosticsState(mem.wram),
      notifications = [];
    mem.onSaveSlot = (slot) => notifications.push(slot);
    saveGame(mem, 3, true);
    saveGame(mem, 3, true);
    assert.deepEqual(notifications, [3, 3]);
    mem.write8(0x12, 0x7b);
    mem.write8(0x16, 0x8c);
    const expected = inspectSaveSlot(mem.sram, 3, true);
    assert.equal(saveSlotValid(mem, 3, true), expected.valid);
    assert.deepEqual(
      [diagnostics.slot, diagnostics.first, diagnostics.low, diagnostics.high],
      [3, expected.sums.first, expected.sums.low, expected.sums.high],
    );
    assert.equal(mem.read8(0x12), 0x7b);
    assert.equal(mem.read8(0x16), 0x8c);
    const state = mainMenuState(mem),
      read = mem.read16.bind(mem),
      reads = [];
    mem.read16 = (at) => {
      reads.push(at);
      return read(at);
    };
    void state.timer;
    void state.window;
    assert.deepEqual(reads, [0x800000 + W.TIMER, 0x800000 + W.MAIN_MENU_WINDOW]);
  });

test('main menu cancellation composes window opening, navigation and release', () => {
  const side = textWindowSide(),
    { h, mem, put, events } = side;
  put(W.WINDOW_ACTIVE, 0xffff);
  put(W.PAD_PREVIOUS, 0);
  const service = events.interrupts.textWait;
  let inputs = 0;
  events.interrupts.textWait = (...args) => {
    if (args[3] !== 0x81b0a9) return service(...args);
    assert.equal(inputs++, 0);
    put(W.PAD_HELD, W.PAD_SELECT);
    put(W.RANDOM_STATE, mem.read16(W.RANDOM_STATE) + 1);
    return true;
  };
  const runner = new SequenceRunner(mainMenuSequence(h, events));
  runner.run(20000);
  assert.equal(runner.done, true);
  assert.equal(inputs, 1);
  assert.equal(mem.read16(W.WINDOW_ACTIVE), 0xffff);
  assert.equal(mainMenuState(mem).window, 2);
});

for (const four of [false, true])
  test(`save menu retains stopped and running timer prefixes (four slots ${four})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      state = mainMenuState(mem);
    const h = { a: { mem, vm: { gameplay: { fourSaveSlots: four } } } };
    mem.write16(0x7e0000 + W.TIMER, 0);
    const blocked = saveMenu(h, {});
    blocked.next().value();
    assert.deepEqual(
      ['left', 'top', 'columns', 'rows'].map((name) => state.opening[name]),
      [10, 10, 14, 6],
    );
    blocked.return();
    mem.write16(0x7e0000 + W.TIMER, 0xffff);
    const allowed = saveMenu(h, {});
    allowed.next().value();
    allowed.next().value();
    assert.deepEqual(
      ['left', 'top', 'columns', 'rows'].map((name) => state.opening[name]),
      [10, 10, 12, four ? 7 : 5],
    );
    allowed.return();
  });
