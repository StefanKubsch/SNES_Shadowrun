// Original palette and cycle extraction. Validated product placement remains in
// src/data/palettes.mjs and palette-cycles.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { hex } from '../src/data/rom-bytes.mjs';
import { CYCLE_TABLE, CYCLES, CYCLE_END } from '../src/data/palette-cycles.mjs';
export { CYCLE_TABLE, CYCLE_END } from '../src/data/palette-cycles.mjs';
import {
  BYTE_BITS,
  HEX_RADIX,
  WORD_HEX_DIGITS,
  BYTE_HEX_DIGITS,
  WORD_SIGN,
} from '../src/constants/bits.mjs';
import { CYCLE_BANK_BASE } from './original-layout-constants.mjs';
const ENTRY_BYTES = 3,
  ENTRY_POINTER = 1,
  HEADER_WORDS = 4,
  HEADER_BYTES = 8,
  FIRST_COLOUR_MASK = WORD_SIGN - 1,
  REVERSE = WORD_SIGN;
const words = (read8, cpu, n) =>
  Array.from({ length: n }, (_, i) => read8(cpu + 2 * i) | (read8(cpu + 2 * i + 1) << BYTE_BITS));
const size = ({ length, steps }) => HEADER_BYTES + 2 * (steps - 1) + length;
const h4 = (v) => hex(v, WORD_HEX_DIGITS);
export function readPalettes(read8, ranges) {
  return ranges.map(([cpu, length]) => {
    if (length & 1) throw new VmFault('palette_length_required', cpu);
    const colors = [];
    for (let i = 0; i < length; i += 2)
      colors.push(
        (read8(cpu + i) | (read8(cpu + i + 1) << BYTE_BITS))
          .toString(HEX_RADIX)
          .toUpperCase()
          .padStart(WORD_HEX_DIGITS, '0'),
      );
    return { cpu, colors };
  });
}

export function readPaletteCycles(read8) {
  let next = CYCLE_TABLE + ENTRY_BYTES * CYCLES;
  return Array.from({ length: CYCLES }, (_, n) => {
    const at = CYCLE_TABLE + ENTRY_BYTES * n,
      record =
        CYCLE_BANK_BASE | read8(at + ENTRY_POINTER) | (read8(at + ENTRY_POINTER + 1) << BYTE_BITS);
    const [first, length, speed, steps] = words(read8, record, HEADER_WORDS);
    if (record !== next || length & 1 || !steps)
      throw new VmFault('palette_cycle_layout_required', record);
    const cycle = {
      palette: hex(read8(at), BYTE_HEX_DIGITS),
      first: h4(first & FIRST_COLOUR_MASK),
      reverse: !!(first & REVERSE),
      length: h4(length),
      speed: h4(speed),
      steps,
      colors: words(read8, record + HEADER_BYTES, (2 * (steps - 1) + length) / 2).map(h4),
    };
    next = record + size({ length, steps });
    if (n === CYCLES - 1 && next !== CYCLE_END)
      throw new VmFault('palette_cycle_layout_required', next);
    return cycle;
  });
}

// Palette ranges of other sources that lie inside the cycle records belong
// to the cycles (the probe saw 8B:FDE3, 10 bytes of the fifth record).
export const outsideCycles = (ranges) =>
  ranges.filter(([cpu, length]) => {
    if (cpu >= CYCLE_TABLE && cpu + length <= CYCLE_END) return false;
    if (cpu < CYCLE_END && cpu + length > CYCLE_TABLE)
      throw new VmFault('palette_cycle_overlap', cpu);
    return true;
  });
