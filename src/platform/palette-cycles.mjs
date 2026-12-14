// Advance the first requesting palette cycle; a zero step ends the pass too.
import { paletteState } from '../platform/palette-state.mjs';
import { BYTE_SIGN, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const SLOTS = 2,
  READY = BYTE_SIGN;

// Advance the palette cycles (81:8076). Returns the slot offset it ended at (0 or 2,
// or 4 after both progressed), the X the original leaves.
export function advancePaletteCycles(wram) {
  const state = paletteState(wram);
  for (let slot = 0; slot < SLOTS; slot++) {
    const x = slot * 2,
      cycle = state.cycle(slot),
      step = cycle.step;
    if (!step) return x;
    const progress = (step + cycle.progress) & WORD_MASK;
    if (!(progress & READY)) {
      cycle.progress = progress;
      continue;
    }
    cycle.progress = progress & (READY - 1);
    const old = cycle.index;
    let index;
    if (cycle.direction & WORD_SIGN) index = ((old === 0 ? cycle.count : old) - 1) & WORD_MASK;
    else {
      index = (old + 1) & WORD_MASK;
      if (index === cycle.count) index = 0;
    }
    cycle.index = index;
    // Twice the index with its bit 15 as the carry into the table address.
    const twice = ((index << 1) & WORD_MASK) + (index >>> (WORD_BITS - 1));
    state.requestPointer = twice + cycle.table;
    state.requestSlotOffset = x;
    return x;
  }
  return SLOTS * 2;
}
