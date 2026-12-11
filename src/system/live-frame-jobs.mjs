// Ordinary frame jobs selected by the scene's installed callback, which holds the job's
// index (src/content/frame-callbacks.mjs); it is not an entry PC or a return address.
import { FRAME_CALLBACKS, frameCallback } from '../content/frame-callbacks.mjs';
import { updateGameFrame } from '../game/game-nmi.mjs';
import { updateMatrixFrame } from '../matrix/matrix-scene.mjs';
import { updateCutsceneFrame } from '../cutscene/cutscene-scene.mjs';
import { updateIntroFrame } from '../intro/intro-scene.mjs';
import {
  updatePrologueFrame,
  updateTitleObjectsFrame,
  updateTitlePanFrame,
  updateTitleScrollFrame,
} from '../frontend/title.mjs';
import { updateStartMenuFrame } from '../frontend/start-menu.mjs';
import { frameControlState } from '../state/frame-control.mjs';
import { taskStop } from './task-stop.mjs';

const JOBS = {
    game: updateGameFrame,
    matrix: updateMatrixFrame,
    cutscene: updateCutsceneFrame,
    intro: updateIntroFrame,
    titleObjects: updateTitleObjectsFrame,
    prologue: updatePrologueFrame,
    titlePan: updateTitlePanFrame,
    titleScroll: updateTitleScrollFrame,
    startMenu: updateStartMenuFrame,
    none: () => {},
  },
  FRAME_JOBS = new Map(
    Object.entries(FRAME_CALLBACKS).map(([name, long]) => [frameCallback(long), JOBS[name]]),
  );

export function runFrameJobs(a, carry) {
  const mem = a.mem,
    state = frameControlState(mem.wram),
    target = state.callback,
    run = FRAME_JOBS.get(target);
  if (!run) taskStop('live_frame_callback_frontier', { target });
  state.advanceCounter();
  run({ a }, carry);
}
