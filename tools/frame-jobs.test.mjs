import test from 'node:test';
import { createSide } from './lift-function-harness.mjs';
import { updateGameFrame } from '../src/game/game-nmi.mjs';
import { updateMatrixFrame } from '../src/matrix/matrix-scene.mjs';
import { updateCutsceneFrame } from '../src/cutscene/cutscene-scene.mjs';
import { updateIntroFrame } from '../src/intro/intro-scene.mjs';
import {
  updatePrologueFrame,
  updateTitleObjectsFrame,
  updateTitlePanFrame,
  updateTitleScrollFrame,
} from '../src/frontend/title.mjs';
import { updateStartMenuFrame } from '../src/frontend/start-menu.mjs';

for (const run of [
  updateGameFrame,
  updateMatrixFrame,
  updateCutsceneFrame,
  updateIntroFrame,
  updatePrologueFrame,
  updateTitleObjectsFrame,
  updateTitlePanFrame,
  updateTitleScrollFrame,
  updateStartMenuFrame,
]) {
  test(`${run.name} runs on the game services alone`, () => {
    const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    // Frame jobs may use memory and devices through h.a, nothing else.
    run(Object.freeze({ a: side.a }), 1);
  });
}
