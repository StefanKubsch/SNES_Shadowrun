import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Menu } from '../standalone/js/menu.mjs';
import { createSaveMenu } from '../standalone/js/save-menu.mjs';
import { readLibrarySave, splitSave } from '../standalone/js/save-library.mjs';
import { menuText } from '../src/browser/ui-language.mjs';
import {
  SRAM_SIZE,
  SRAM_SIZE_FOUR_SLOTS,
  SAVED_BYTES,
  SLOT_OFFSETS_FOUR,
} from '../src/storage/srm.mjs';
import { describeSaveSlots } from '../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../src/browser/save-preview.mjs';

const APARTMENT = new URL('./mesen/saves/apartment.srm', import.meta.url);
const fixture = () => Uint8Array.from(readFileSync(APARTMENT));

function openSaves({
  inGame = false,
  page = 'files',
  font = null,
  sram = null,
  details,
  stored = new Map(),
  decodePreview = () => null,
} = {}) {
  const menu = new Menu(font, { items: () => [] });
  const commands = [];
  let result;
  const host = {
    readSave: () => sram?.buffer ?? null,
    listSaveFiles: () => [...stored.keys()].sort().reverse(),
    writeSaveFile(id, contents) {
      assert.equal(stored.has(id), false);
      stored.set(id, contents);
      return true;
    },
    readSaveFile: (id) => stored.get(id),
    saveDialog() {},
    pollSaveDialog: () => result,
    readSaveDetails: () => details,
    decodePreview,
  };
  const saves = createSaveMenu({
    host,
    language: () => 'en',
    text: (key, values) => menuText('en', key, values),
    inGame: () => inGame,
    load: (id) => commands.push({ load: id }),
    send: (data) => commands.push(data),
  });
  menu.show();
  saves[page].activate(menu);
  return {
    menu,
    saves,
    commands,
    stored,
    host,
    completeDialog(value) {
      result = value;
      saves.poll(menu);
      result = undefined;
    },
  };
}

test('each valid imported slot becomes its own file beside existing games', () => {
  const original = fixture();
  const imported = new Uint8Array(SRAM_SIZE_FOUR_SLOTS);
  imported.set(original);
  imported.set(original.subarray(0, SAVED_BYTES), SLOT_OFFSETS_FOUR[3]);
  imported[SLOT_OFFSETS_FOUR[2]] = 0xff; // This slot fails its checksum.
  assert.deepEqual(describeSaveSlots(imported).map(Boolean), [true, false, false, true]);
  const { menu, saves, stored, host, completeDialog } = openSaves({
    sram: original,
    stored: new Map([['2026121812345-1234', splitSave(original)[0].contents]]),
  });
  assert.equal(stored.size, 2, 'one legacy save is copied on first opening');
  menu.action('accept');
  assert.equal(saves.dialogOpen, true);
  completeDialog('invalid');
  assert.match(menu.page.page.footer(), /8 or 16 KiB/);
  menu.action('accept');
  completeDialog(imported.buffer);
  assert.equal(stored.size, 4);
  assert.match(menu.page.page.footer(), /Imported 2 of 2/);
  for (const id of stored.keys()) {
    const { save, detail } = readLibrarySave(host, id);
    assert.deepEqual(describeSaveSlots(save).map(Boolean), [true, false]);
    assert.equal(detail.identity, describeSaveSlots(original)[0].identity);
  }
  assert.equal(imported.length, SRAM_SIZE_FOUR_SLOTS);
  assert.equal(original.length, SRAM_SIZE);
});

test('live save creates a new entry and displays the worker refusal on return', () => {
  const { menu, saves, commands } = openSaves({ inGame: true, page: 'save' });
  assert.equal(menu.entries().length, 1);
  menu.action('accept');
  assert.equal(menu.open, false);
  assert.deepEqual(commands, [{ command: 'save-slot', slot: 0 }]);
  saves.saved(-1, menu);
  menu.show();
  saves.save.activate(menu);
  assert.match(menu.page.page.footer(), /Jake can move freely/);
  assert.equal(menu.entries()[0].disabled(), false);
});

test('the legacy save keeps its preview and save time after migration', () => {
  const sram = fixture();
  const [slot] = describeSaveSlots(sram);
  const url = 'data:image/png;base64,AAAA';
  const preview = new Uint8Array(PREVIEW_WIDTH * PREVIEW_HEIGHT * 4);
  for (let at = 0; at < preview.length; at += 4) preview.set([200, 10, 20, 255], at);
  const draws = [];
  const font = {
    measure: (text) => [...text].length * 5,
    draw: (_, x, y, text) => draws.push(text),
  };
  const { menu } = openSaves({
    font,
    sram,
    page: 'load',
    details: JSON.stringify([
      { identity: slot.identity, savedAt: '2026-12-17T20:05:00.000Z', preview: url },
    ]),
    decodePreview(text) {
      assert.equal(text, url);
      return [PREVIEW_WIDTH, PREVIEW_HEIGHT, preview];
    },
  });
  const image = menu.render(480, 360);
  let red = 0;
  for (let at = 0; at < image.pixels.length; at += 4)
    if (image.pixels[at] === 200 && image.pixels[at + 1] === 10 && image.pixels[at + 2] === 20)
      red++;
  assert.equal(red, PREVIEW_WIDTH * PREVIEW_HEIGHT);
  assert.ok(draws.includes('Jake’s apartment'));
  assert.ok(draws.some((text) => /\b26\b/.test(text) && /\d:\d\d/.test(text)));
});

test('loading while playing asks before discarding progress', () => {
  const { menu, commands, saves } = openSaves({ inGame: true, page: 'load', sram: fixture() });
  menu.action('accept');
  assert.match(menu.entries()[0].help(), /Progress since your last save/);
  menu.action('accept');
  assert.deepEqual(commands, []);
  menu.action('accept');
  menu.action('down');
  menu.action('accept');
  assert.equal(menu.open, false);
  assert.deepEqual(commands, [{ load: '0000000000000-1' }]);
  saves.saved(-3, menu);
  assert.equal(menu.page.page.title(), 'Load game');
  assert.match(menu.page.page.footer(), /could not be loaded/);
});

test('a start-screen load can select a save beyond the first page', () => {
  const contents = splitSave(fixture())[0].contents;
  const stored = new Map(
    Array.from({ length: 10 }, (_, n) => ['202612181234' + n + '-1234', contents]),
  );
  const { menu, commands, saves } = openSaves({ page: 'load', stored });
  saves.showLoad(menu);
  assert.equal(menu.entries().length, 9);
  menu.action('up');
  menu.action('accept');
  assert.equal(menu.entries().length, 3);
  assert.equal(menu.entries()[0].label(), 'Game 2');
  menu.action('accept');
  assert.equal(menu.open, false);
  assert.deepEqual(commands, [{ load: '2026121812341-1234' }]);
});

test('Continue follows the newest readable save and uses legacy dates before the first new save', () => {
  const sram = fixture();
  const [detail] = describeSaveSlots(sram);
  const backup = (savedAt) => splitSave(sram, [{ ...detail, savedAt }])[0].contents;
  const stored = new Map([
    ['0000000000000-1', backup('2026-12-17T10:00:00Z')],
    ['0000000000000-4', backup('2026-12-16T10:00:00Z')],
    ['2026121812346-1234', 'unreadable'],
  ]);
  const { saves } = openSaves({ stored });
  assert.equal(saves.latest(), '0000000000000-1');
  stored.set('2026121812345-1234', backup(null));
  assert.equal(saves.latest(), '2026121812345-1234');
  stored.clear();
  assert.equal(saves.latest(), undefined);
});
