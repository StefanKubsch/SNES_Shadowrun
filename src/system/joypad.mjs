import { gameFrameState } from '../state/game-frame.mjs';
// The newly pressed buttons (lifted from 80:9E1A; long form 80:F298). The platform
// reads the held buttons (src/platform/controller.mjs); the game loop derives the newly
// pressed ones, resets on Select, Start, L and R and drops invalid words.
import { taskStop } from './task-stop.mjs';
import { BUTTON, CONTROLLER_BUTTONS } from '../constants/buttons.mjs';

// Select, Start, L and R together reset the game (80:9E2F selects 80:9E3D); bits outside
// the twelve buttons are never set by a standard controller and void the word.
const SOFT_RESET_BUTTONS = BUTTON.select | BUTTON.start | BUTTON.l | BUTTON.r;

// The newly pressed buttons from the held ones (80:9E1A). The soft reset stops at
// the frontier of the reset entry, as the register-level version does.
export function takePadPresses(wram) {
  const state = gameFrameState(wram),
    held = state.padHeld;
  state.padPressed = (held ^ state.padPrevious) & held;
  state.padPrevious = held;
  if (held === SOFT_RESET_BUTTONS)
    taskStop('task_reset_source_required', {
      pc: 0x809e2f,
      target: 0x809e3d,
      startupTarget: 0x80e382,
    });
  if (held & ~CONTROLLER_BUTTONS) {
    state.padHeld = 0;
    state.padPressed = 0;
  }
}
