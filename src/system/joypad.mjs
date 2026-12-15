import { gameFrameState } from '../state/game-frame.mjs';
// The joypad (lifted from 80:9E0B and 80:9E1A; long forms 80:F290 and 80:F298,
// register-level versions in proof/system/main-scene-wait.mjs and
// proof/system/native-input-apu.mjs). The NMI stores the held buttons; the game
// loop derives the newly pressed ones.
import { BUTTON } from '../constants/buttons.mjs';
import { taskStop } from './task-stop.mjs';
import { HVBJOY, STDCNTRL1L } from '../constants/hardware-registers.mjs';

const AUTO_READ_BUSY = 1,
  // Original instructions, the sites of the device model.
  STATUS_SITE = 0x809e0b,
  PAD_SITE = 0x809e13,
  // Select, Start, L and R together reset the game (80:9E2F selects 80:9E3D); the
  // low four bits are never set by a standard controller and void the word.
  SOFT_RESET_BUTTONS = BUTTON.select | BUTTON.start | BUTTON.l | BUTTON.r,
  INVALID_PAD_BITS = 0x000f;

// The buttons held on controller 1 (PAD_* bits in src/data/wram.mjs): wait while
// HVBJOY bit 0 reports the automatic read, then take the word.
export function readJoypad(port) {
  while (port.read(HVBJOY, 2, STATUS_SITE) & AUTO_READ_BUSY);
  return port.read(STDCNTRL1L, 2, PAD_SITE);
}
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
  if (held & INVALID_PAD_BITS) {
    state.padHeld = 0;
    state.padPressed = 0;
  }
}
