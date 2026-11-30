// The outer game owner (lifted from 80:A139 and its resume point 80:A157;
// register-level reference retired on 2026-11-25).
//
// The owner runs the title cycle until the player chooses a game, sets up its
// audio and returns the choice. After a game, the caller requests the cycle
// without the title. No game return frame is created.
import { titleCycle } from './title-cycle.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { setUpGameAudio } from '../intro/intro-scene.mjs';
import {
  gameStartupState,
  STARTUP_MUSIC_OPTIONS,
  STOPPED_STARTUP_TIMER,
} from '../state/game-start.mjs';
import { readSaveSettings } from '../storage/srm.mjs';

// The owner's entry after the start-up, its resume point after a game, and the
// return word of its JSR 9688 at A154 (the main loop's final RTS lands on A157).
export const GAME_OWNER_ENTRY = 0xa139,
  GAME_OWNER_RESUME = 0xa157,
  GAME_OWNER_RETURN_WORD = 0xa156;
// 80:A139 / 80:A157: the caller explicitly chooses whether to show the title.
// The selected save slot or new-game marker is returned as a value. Direct page
// word 0 is retained for legacy callers; it does not select live control flow.
export function* gameOwnerSequence(h, events, showTitle = true) {
  const state = gameStartupState(h.a.mem.wram);
  yield () => {
    // The cycle keeps the music on and restores it after the attract game.
    state.musicOptions = STARTUP_MUSIC_OPTIONS;
  };
  const choice = yield* titleCycle(h, events, showTitle);
  yield () => {
    state.choice = choice;
    // The game plays music as the saved setting says.
    state.musicOptions = readSaveSettings(h.a.mem.sram).musicWord;
    setUpGameAudio(sceneRuntime(h));
    // The game starts without a countdown.
    state.timer = STOPPED_STARTUP_TIMER;
  };
  return choice;
}
