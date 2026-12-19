import test from 'node:test';
import assert from 'node:assert/strict';
import { readAsset } from './cartridge-harness.mjs';
import { loadSave } from './mesen-plans.mjs';
import { livePlanDriver } from './live-plan-driver.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { SaveWatch, importSave, saveFromText, saveToText } from '../src/browser/save-file.mjs';
import { SavePreview, previewRoomKeys } from '../src/browser/save-preview.mjs';
import { WINDOW_LAST_INDEX } from '../src/data/wram.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { buildLanguage, loadLanguageAsset } from '../src/data/language.mjs';
import { inspectSaveSlot } from '../src/storage/srm.mjs';
import { saveAnywhereReachable } from '../src/game/save-anywhere.mjs';
import { gameStartupState } from '../src/state/game-start.mjs';
import { windowManagerState } from '../src/state/windows.mjs';

// Save game in the browser (src/browser/save-file.mjs): .srm files are the
// raw 8 KiB SRAM, and the localStorage text returns them unchanged.
test('a save file is the raw 8 KiB SRAM and survives the browser storage text', () => {
  const bytes = Uint8Array.from({ length: 0x2000 }, (_, i) => (i * 7) & 255);
  assert.deepEqual(saveFromText(saveToText(bytes)), bytes);
  assert.equal(saveFromText(null), null);
  assert.equal(saveFromText('AAAA'), null);
  assert.throws(() => importSave(new Uint8Array(0x2001)), /8192 bytes/);
  assert.notEqual(importSave(bytes), bytes);
});
test('the save watch reports a changed SRAM once it stayed unchanged for a frame', () => {
  const sram = new Uint8Array(0x2000),
    watch = new SaveWatch(sram);
  assert.equal(watch.check(), null);
  sram[5] = 1;
  assert.equal(watch.check(), null);
  sram[6] = 2;
  assert.equal(watch.check(), null);
  const saved = watch.check();
  assert.deepEqual([saved[5], saved[6]], [1, 2]);
  assert.equal(watch.check(), null, 'reported once');
  sram[5] = 0;
  sram[5] = 1;
  assert.equal(watch.check(), null, 'unchanged against the reported state');
});

// Live from the reset with the Mesen save game apartment (slot 1): title menu
// "Start saved game", "Resume game 1" loads Jake's apartment; at the bed "Save game",
// "Save game 2". Native loading and saving give the loaded state in slot 2 (from 0FFE,
// 0FFE bytes per slot); only bytes 0/1 and 24C of the slot differ (checksum and
// an unidentified byte). The waits are lag-free (shorter than in the Mesen plan
// SAVES.apartment).
const START = 0x1000,
  DOWN = 0x0400,
  SLOT = 0x0ffe;
const TITLE = (k) =>
  (k >= 3000 && k < 3004) || (k >= 3300 && k < 3304) || (k >= 3600 && k < 3604)
    ? START
    : k >= 3150 && k < 3154
      ? DOWN
      : 0;
const BED_SAVE = [
  ['press', 'b'],
  ['glove', 122, 155],
  ['wait', 8],
  ['press', 'b', 40],
  ['press', 'down', 20],
  ['press', 'b', 80],
  ['wait', 400],
  ['press', 'down', 20],
  ['press', 'b', 80],
  ['wait', 60],
  ['press', 'down', 20],
  ['press', 'down', 20],
  ['press', 'b', 120],
  ['wait', 60],
];
const gameData = await loadCartridge(readAsset);
const german = buildLanguage(await loadLanguageAsset(readAsset, 'de'), gameData.gameContent.tables);
for (const [language, saveLabel] of [
  ['en', 'Save game'],
  ['de', 'Spiel sichern'],
])
  test(
    `the ${language} game shows the bed menu, saves and reloads slot 2 with product data`,
    { timeout: 900000 },
    () => {
      const loaded = new Uint8Array(loadSave('apartment'));
      let driver = null,
        watch = null,
        preview = null,
        sawSaveLabel = false;
      const reports = [];
      const label = Buffer.from(saveLabel, 'ascii');
      const game = new LiveGame(gameData, {
        sram: loaded,
        language,
        languages: { de: german },
        pad: (k) => {
          if (k < 5000) return TITLE(k);
          driver ??= livePlanDriver(BED_SAVE, game.memory.wram, () => game.loop.rounds);
          return driver.pad(k);
        },
        onFrame: (f) => {
          if (driver && !sawSaveLabel) {
            const text = windowManagerState(game.memory.wram);
            sawSaveLabel =
              label.every((code, index) => text.readTextByte(index) === code) &&
              text.readTextByte(label.length) === 0;
          }
          preview.observe(game, f.pixels);
          const save = watch.check();
          if (save)
            reports.push({
              nmi: f.nmi,
              save,
              preview: preview.take(),
              window: game.memory.wram[WINDOW_LAST_INDEX],
            });
        },
      });
      watch = new SaveWatch(game.memory.sram);
      game.memory.onSaveSlot = (slot) => watch.request(slot);
      preview = new SavePreview(previewRoomKeys(game.memory.gameContent));
      while (game.nmis < 7500 && !driver?.done()) game.step();
      assert.ok(driver?.done(), 'the bed input route finishes');
      assert.ok(sawSaveLabel, `the bed menu printed ${saveLabel}`);
      const sram = game.memory.sram,
        differs = [];
      for (let i = 0; i < SLOT; i++) if (sram[SLOT + i] !== loaded[i]) differs.push(i);
      assert.deepEqual(differs, [0, 1, 0x24c]);
      assert.deepEqual(sram.subarray(0, SLOT), loaded.subarray(0, SLOT), 'slot 1 unchanged');
      // The browser receives the finished save once, after the bed menu.
      assert.equal(reports.length, 1, JSON.stringify(reports.map((r) => r.nmi)));
      assert.ok(reports[0].nmi > 5700);
      assert.deepEqual(reports[0].save, sram);
      assert.ok(reports[0].preview, 'the apartment view survives the intermediate bed room');
      assert.equal(
        reports[0].preview.room,
        loaded[2] | (loaded[3] << 8),
        'bed save keeps the unobstructed apartment view',
      );
      assert.ok(reports[0].preview.pixels.some((value) => value !== 0));
      assert.notEqual(
        reports[0].window,
        0xfe,
        'the save notification arrives with the bed menu open',
      );
      assert.equal(game.dataOutsideBlank, 0);

      const savedSlot = inspectSaveSlot(sram, 1);
      assert.ok(savedSlot.valid, 'slot 2 contains a valid save');
      const imported = importSave(saveFromText(saveToText(sram)));
      // Leave only slot 2 available so this restore proves which save the new session loads.
      imported.fill(0, 0, SLOT);
      assert.equal(
        inspectSaveSlot(imported, 0).valid,
        false,
        'slot 1 is unavailable for the reload',
      );
      assert.deepEqual(
        inspectSaveSlot(imported, 1).bytes,
        savedSlot.bytes,
        'slot 2 survives export and import',
      );
      const reloaded = new LiveGame(gameData, {
        sram: imported,
        startSlot: 1,
        language,
        languages: { de: german },
      });
      while (reloaded.nmis < 120 && !saveAnywhereReachable(reloaded)) reloaded.step();
      assert.ok(saveAnywhereReachable(reloaded), 'player control returns after reloading');
      assert.equal(gameStartupState(reloaded.memory.wram).room.room, savedSlot.room);
    },
  );
