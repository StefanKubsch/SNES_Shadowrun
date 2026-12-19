import { toWram } from './to-wram.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readAsset } from './cartridge-harness.mjs';
import { loadSave } from './mesen-plans.mjs';
import { livePlanDriver } from './live-plan-driver.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { buildLanguage, loadLanguageAsset } from '../src/data/language.mjs';
import { windowManagerState } from '../src/state/windows.mjs';

// Spell via X, live from the apartment save game (Jake has no spell there, so
// the test writes Magic 3 to his record 7E:3BFC, the six spell levels to
// 7E:3C07..3C0C and 30 magic points to 7E:3C96, as the Mesen coverage scenario
// "status" does). Status screen (Start), Magic, Heal (the second spell) as X
// spell, then X and B cast it at "Me". The expected bytes come from the same
// sequence in Mesen (tools/mesen/explore.lua watch, 2026-11-01): 1CE2 = 3 and
// 1D99 = 1 after the choice; 1D67 = 56, 3D0D 82 -> 81 and 3D11 92 -> 91 after
// the cast; the magic points stay 30 (Heal at full health costs nothing).
const START = 0x1000,
  DOWN = 0x0400;
const TITLE = (k) =>
  (k >= 3000 && k < 3004) || (k >= 3300 && k < 3304) || (k >= 3600 && k < 3604)
    ? START
    : k >= 3150 && k < 3154
      ? DOWN
      : 0;
const SELECT = [
  ['wait', 60],
  ['press', 'start', 150],
  ['wait', 150],
  ['press', 'down', 30],
  ['press', 'down', 30],
  ['press', 'b', 120],
  ['press', 'down', 30],
  ['press', 'down', 30],
  ['press', 'b', 120],
  ['press', 'b', 120],
  ['wait', 60],
];
const CAST = [
  ['press', 'x', 30],
  ['press', 'b', 60],
  ['wait', 200],
];
const gameData = await loadCartridge(readAsset);
const german = buildLanguage(await loadLanguageAsset(readAsset, 'de'), gameData.gameContent.tables);
for (const [language, spellLabel] of [
  ['en', 'Heal'],
  ['de', 'Heilen'],
])
  test(
    `the ${language} status screen shows ${spellLabel} and casts it with X using product data`,
    { timeout: 900000 },
    () => {
      let driver = null,
        chosen = null,
        sawSpellLabel = false;
      const label = Buffer.from(spellLabel, 'ascii');
      const game = new LiveGame(gameData, {
        sram: new Uint8Array(loadSave('apartment')),
        language,
        languages: { de: german },
        onPicture() {
          if (!driver || chosen || sawSpellLabel) return;
          const text = windowManagerState(game.memory.wram);
          const separator = text.readTextByte(label.length);
          sawSpellLabel =
            (separator === 0x20 || separator === 0x08) &&
            label.every((code, index) => text.readTextByte(index) === code);
        },
        pad: (k) => {
          if (k < 5000) return TITLE(k);
          const wram = game.memory.wram;
          if (!driver) {
            game.memory.write8(0x7e3bfc, 3);
            [1, 2, 1, 1, 1, 1].forEach((value, i) => game.memory.write8(0x7e3c07 + i, value));
            game.memory.write16(0x7e3c96, 30);
            driver = livePlanDriver(SELECT, wram, () => game.loop.rounds);
          }
          if (driver.done() && !chosen) {
            chosen = toWram(game.memory);
            driver = livePlanDriver(CAST, wram, () => game.loop.rounds);
          }
          return driver.pad(k);
        },
      });
      while (game.nmis < 8000 && (!chosen || !driver.done())) game.step();
      assert.ok(chosen && driver.done(), 'the selection and cast route finishes');
      assert.ok(sawSpellLabel, `the spell menu printed ${spellLabel}`);
      const wram = toWram(game.memory);
      assert.deepEqual([chosen[0x1ce2], chosen[0x1d99]], [3, 1], 'Heal chosen as X spell');
      assert.deepEqual([chosen[0x3d0d], chosen[0x3d11]], [0x82, 0x92]);
      assert.deepEqual(
        [wram[0x1d67], wram[0x3d0d], wram[0x3d11]],
        [0x56, 0x81, 0x91],
        'cast at Me',
      );
      assert.equal(
        wram[0x3c96] | (wram[0x3c97] << 8),
        30,
        'Heal at full health costs no magic points',
      );
    },
  );
