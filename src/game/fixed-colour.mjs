// Apply requested flashes and colour ramps in the original priority order.
import { paletteState } from '../platform/palette-state.mjs';
import { colourRampLevel } from '../platform/colour-ramp.mjs';
import { clearColourEffect, showColourFlash, showColourRamp } from '../platform/colour-effects.mjs';

const PHASE_START = 0x180;
const REQUEST_RESET = 0x8000,
  RESET_KEEP = 0x7ffc,
  FLASH = 1,
  FAST_RAMP = 2,
  SLOW_RAMP = 4,
  FAST_STEP = 0x40,
  SLOW_STEP = 0x10,
  FAST_SHIFT = 3,
  SLOW_SHIFT = 4,
  PHASE_MASK = 0x1ff,
  FAST_RAMP_END = 0x180;

// No colour effect requested, its phase at the start, the effect cleared (81:8861).
// m: {wram, video}.
export function resetFixedColour({ wram, video }) {
  const state = paletteState(wram);
  state.colourRequest = 0;
  state.colourPhase = PHASE_START;
  clearColourEffect(video);
}

// The colour effect of the main loop (81:8877): a reset, a flash, or a step of the
// fast grey or slow red ramp. m: {mem, wram, video}. Returns the new phase on a ramp,
// the X the original leaves (otherwise it keeps X).
export function applyColourEffect({ mem, wram, video }) {
  const state = paletteState(wram);
  const request = state.colourRequest;
  if (request & REQUEST_RESET) {
    state.colourRequest = request & RESET_KEEP;
    clearColourEffect(video);
    return;
  }
  if (request & FLASH) {
    showColourFlash(video);
    state.colourRequest = request & ~FLASH;
    return;
  }
  const fast = Boolean(request & FAST_RAMP);
  if (!fast && !(request & SLOW_RAMP)) return;
  const phase = (state.colourPhase + (fast ? FAST_STEP : SLOW_STEP)) & PHASE_MASK;
  state.colourPhase = phase;
  let level = colourRampLevel(mem, phase) >>> (fast ? FAST_SHIFT : SLOW_SHIFT);
  if (level) level--;
  showColourRamp(video, level, fast);
  if (fast && phase === FAST_RAMP_END) state.colourRequest = request & ~FAST_RAMP;
  return phase;
}
