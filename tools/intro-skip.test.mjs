import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import {
  DEFAULT_GAMEPLAY,
  ORIGINAL_GAMEPLAY,
  gameplaySettings,
  storedGameplay,
} from '../src/game/bugfixes.mjs';
import { startMenuWaiting } from '../src/game/credits.mjs';

// skipIntro (docs/INTRO-SKIP.md): settings and recordings without the key keep the
// original start; the browser default is off.
test('skipIntro is off by default and absent keys keep the original start', () => {
  const { skipIntro, ...withoutSkip } = DEFAULT_GAMEPLAY;
  assert.equal(skipIntro, false);
  assert.equal(ORIGINAL_GAMEPLAY.skipIntro, false);
  assert.equal(storedGameplay(JSON.stringify(withoutSkip)).skipIntro, false);
  assert.equal(gameplaySettings(withoutSkip).skipIntro, false);
  assert.equal(gameplaySettings({ ...withoutSkip, skipIntro: true }).skipIntro, true);
  assert.throws(() => gameplaySettings({ ...withoutSkip, skipIntro: 1 }));
});

// The original cold start reaches the waiting start menu after about 3270 frames
// (both copyright screens, prologue and title). With skipIntro the menu waits within
// the sound driver upload and the menu song cue; Start then begins a new game.
const SKIPPED_MENU_LIMIT = 200,
  START_BUTTON = 0x1000;
test('skipIntro opens the start menu at once and Start begins a new game', () => {
  let menuAt = null;
  const game = new LiveGame(cartridge, {
    gameplay: { ...DEFAULT_GAMEPLAY, skipIntro: true },
    pad: (k) => (menuAt !== null && k >= menuAt + 60 && k % 150 < 4 ? START_BUTTON : 0),
  });
  game.vm.startMenuCredits = false;
  while (menuAt === null && game.nmis < SKIPPED_MENU_LIMIT) {
    game.step();
    if (startMenuWaiting(game)) menuAt = game.nmis;
  }
  assert.ok(menuAt !== null, 'start menu waits before frame ' + SKIPPED_MENU_LIMIT);
  while (!game.loop.ownsGame && game.nmis < menuAt + 1000) game.step();
  assert.ok(game.loop.ownsGame, 'main loop owns the game');
  assert.equal(game.dataOutsideBlank, 0);
});
