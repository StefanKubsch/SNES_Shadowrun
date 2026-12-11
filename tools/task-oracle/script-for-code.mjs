// Original bytecode-entry lookup for the WRAM task oracle only.
import * as V from '../original-vm-layout.mjs';
import { WORD_BITS, LONG_MASK } from '../../src/constants/bits.mjs';
const SCRIPT_HEADER_BYTES = 2;
export function scriptForCode(mem, code, count) {
  for (let id = 0; id < count; id++) {
    const header =
      (mem.read8(V.SCRIPT_BANKS + id) << WORD_BITS) | mem.read16(V.SCRIPT_POINTERS + 2 * id);
    if (((header + SCRIPT_HEADER_BYTES) & LONG_MASK) === code) return id;
  }
  return null;
}
