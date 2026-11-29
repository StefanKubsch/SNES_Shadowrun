// Apply requested flashes and colour ramps in the original priority order.
import { paletteState } from '../state/palettes.mjs';
import { COLDATA_BLUE, COLDATA_GREEN, COLDATA_RED } from '../constants/ppu.mjs';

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
  FAST_RAMP_END = 0x180,
  // The colour ramp in bank 80, one level byte per phase.
  COLOUR_RAMP = 0x80d3d1;
const FLASH_FIXED_COLOUR = 0xe5,
  FLASH_COLOUR_MATH = 0xe3,
  RAMP_COLOUR_MATH = 0x23;

// The fixed colour black and colour math off (81:886A).
export function clearFixedColour(video) {
  video.setFixedColour(COLDATA_RED | COLDATA_GREEN | COLDATA_BLUE);
  video.setColourMathLayers(0);
}
// No colour effect requested, its phase at the start, the fixed colour cleared
// (81:8861). m: {wram, video}.
export function resetFixedColour({ wram, video }) {
  const state = paletteState(wram);
  state.colourRequest = 0;
  state.colourPhase = PHASE_START;
  clearFixedColour(video);
}

// The colour effect of the main loop (81:8877). m: {mem, wram, video}. Returns the
// new phase on a ramp, the X the original leaves (otherwise it keeps X).
export function applyColourEffect({ mem, wram, video }) {
  const state = paletteState(wram);
  const request = state.colourRequest;
  if (request & REQUEST_RESET) {
    state.colourRequest = request & RESET_KEEP;
    clearFixedColour(video);
    return;
  }
  if (request & FLASH) {
    video.setFixedColour(FLASH_FIXED_COLOUR);
    video.setColourMathLayers(FLASH_COLOUR_MATH);
    state.colourRequest = request & ~FLASH;
    return;
  }
  const fast = Boolean(request & FAST_RAMP);
  if (!fast && !(request & SLOW_RAMP)) return;
  const phase = (state.colourPhase + (fast ? FAST_STEP : SLOW_STEP)) & PHASE_MASK;
  state.colourPhase = phase;
  let level = mem.read8(COLOUR_RAMP + phase) >>> (fast ? FAST_SHIFT : SLOW_SHIFT);
  if (level) level--;
  if (fast) video.setFixedColour(level | COLDATA_RED | COLDATA_GREEN | COLDATA_BLUE);
  else {
    video.setFixedColour(level | COLDATA_RED);
    video.setFixedColour(COLDATA_GREEN | COLDATA_BLUE);
  }
  video.setColourMathLayers(RAMP_COLOUR_MATH);
  if (fast && phase === FAST_RAMP_END) state.colourRequest = request & ~FAST_RAMP;
  return phase;
}
