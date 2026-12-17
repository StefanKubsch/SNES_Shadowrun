import assert from 'node:assert/strict';
import test from 'node:test';
import { Menu } from '../standalone/js/menu.mjs';
import { createSaveMenu } from '../standalone/js/save-menu.mjs';
import { menuText } from '../src/browser/ui-language.mjs';
import { SRAM_SIZE, SRAM_SIZE_FOUR_SLOTS } from '../src/storage/srm.mjs';

function openSaves({ inGame = false, fourSlots = false } = {}) {
  const menu = new Menu(null, { items: () => [] });
  const commands = [];
  const writes = [];
  let stored = new ArrayBuffer(SRAM_SIZE);
  let result;
  const saves = createSaveMenu({
    host: {
      readSave: () => stored,
      writeSave(bytes) {
        writes.push(bytes);
        stored = bytes.buffer;
        return true;
      },
      saveDialog(exporting) {
        assert.equal(exporting, false);
      },
      pollSaveDialog: () => result,
    },
    language: () => 'en',
    text: (key, values) => menuText('en', key, values),
    atStart: () => !inGame,
    inGame: () => inGame,
    fourSlots: () => fourSlots,
    send: (data) => commands.push(data),
  });
  menu.show();
  saves.open(menu);
  return {
    menu,
    saves,
    commands,
    writes,
    completeDialog(value) {
      result = value;
      saves.poll(menu);
      result = undefined;
    },
  };
}

test('SRM import waits for confirmation and defaults to keeping the existing save', () => {
  const { menu, saves, writes, completeDialog } = openSaves();
  const imported = new Uint8Array(SRAM_SIZE_FOUR_SLOTS).fill(0xa5);
  const chooseImport = () => {
    menu.page.index = 2;
    menu.action('accept');
    assert.equal(saves.dialogOpen, true);
  };
  chooseImport();
  completeDialog('invalid');
  assert.match(menu.page.page.footer(), /8 or 16 KiB/);
  chooseImport();
  completeDialog('cancelled');
  chooseImport();
  completeDialog(imported.buffer);
  menu.action('accept');
  assert.deepEqual(writes, []);
  chooseImport();
  completeDialog(imported.buffer);
  menu.action('down');
  menu.action('accept');
  assert.deepEqual(writes, [imported]);
  assert.match(menu.page.page.footer(), /^Imported/);
});

test('live save offers the configured slots and displays the worker refusal on return', () => {
  const { menu, saves, commands } = openSaves({ inGame: true, fourSlots: true });
  assert.equal(menu.entries()[4].disabled(), true);
  menu.page.index = 3;
  menu.action('accept');
  assert.equal(menu.open, false);
  assert.deepEqual(commands, [{ command: 'save-slot', slot: 3 }]);
  saves.saved(-1, menu);
  menu.show();
  saves.open(menu);
  assert.match(menu.page.page.footer(), /Jake can move freely/);
  assert.equal(menu.entries()[3].disabled(), false);
});
