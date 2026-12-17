import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Menu } from '../standalone/js/menu.mjs';
import { createSaveMenu } from '../standalone/js/save-menu.mjs';
import { menuText } from '../src/browser/ui-language.mjs';
import { SRAM_SIZE, SRAM_SIZE_FOUR_SLOTS } from '../src/storage/srm.mjs';
import { describeSaveSlots } from '../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../src/browser/save-preview.mjs';

const APARTMENT = new URL('./mesen/saves/apartment.srm', import.meta.url);

function openSaves({
  inGame = false,
  fourSlots = false,
  font = null,
  sram = new ArrayBuffer(SRAM_SIZE),
  details,
  decodePreview = () => null,
} = {}) {
  const menu = new Menu(font, { items: () => [] });
  const commands = [];
  const writes = [];
  let stored = sram;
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
      readSaveDetails: () => details,
      decodePreview,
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

test('save page shows the chosen slot preview with its room and time', () => {
  const sram = new Uint8Array(readFileSync(APARTMENT));
  const [slot] = describeSaveSlots(sram);
  assert.ok(slot, 'the apartment fixture has a game in slot 1');
  const url = 'data:image/png;base64,AAAA';
  const preview = new Uint8Array(PREVIEW_WIDTH * PREVIEW_HEIGHT * 4);
  for (let at = 0; at < preview.length; at += 4) preview.set([200, 10, 20, 255], at);
  const decoded = [];
  const draws = [];
  const font = {
    measure: (text) => [...text].length * 5,
    draw: (_, x, y, text) => draws.push(text),
  };
  const { menu } = openSaves({
    font,
    sram: sram.buffer,
    details: JSON.stringify([
      { identity: slot.identity, savedAt: '2026-12-17T20:05:00.000Z', preview: url },
    ]),
    decodePreview(text) {
      decoded.push(text);
      return [PREVIEW_WIDTH, PREVIEW_HEIGHT, preview];
    },
  });
  const red = ({ pixels }) => {
    let count = 0;
    for (let at = 0; at < pixels.length; at += 4)
      if (pixels[at] === 200 && pixels[at + 1] === 10 && pixels[at + 2] === 20) count++;
    return count;
  };
  const image = menu.render(720, 540);
  assert.equal(red(image), PREVIEW_WIDTH * PREVIEW_HEIGHT);
  assert.ok(draws.includes('Jake’s apartment'), draws.join(' | '));
  assert.ok(draws.some((text) => /\b26\b/.test(text) && /\d:\d\d/.test(text)));
  // The second slot is empty: no image, its placeholder text instead.
  menu.action('down');
  draws.length = 0;
  assert.equal(red(menu.render(720, 540)), 0);
  assert.ok(draws.includes(menuText('en', 'saveSlotEmpty')));
  menu.action('up');
  menu.render(720, 540);
  assert.deepEqual(decoded, [url], 'the decoded preview is reused');
});
