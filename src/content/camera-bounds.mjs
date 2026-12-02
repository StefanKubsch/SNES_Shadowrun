// Live room bounds for the two projected camera axes. The encoded source pointer
// precedes the first limit by one byte; layout knowledge remains here for phase 4.
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
const MINIMUM_A = 1,
  MAXIMUM_A = 3,
  MINIMUM_B = 5,
  MAXIMUM_B = 7;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const views = new WeakMap();

// Keep only the most recent view per memory; no limit value is cached. Repeated
// reads and reads after callbacks still observe the source at that instant.
export function cameraBoundsContent(mem, address) {
  const cached = views.get(mem);
  if (cached && cached.address === address) return cached.view;
  const view = {
    get minimumA() {
      return readWord(mem, address + MINIMUM_A);
    },
    get maximumA() {
      return readWord(mem, address + MAXIMUM_A);
    },
    get minimumB() {
      return readWord(mem, address + MINIMUM_B);
    },
    get maximumB() {
      return readWord(mem, address + MAXIMUM_B);
    },
  };
  views.set(mem, { address, view });
  return view;
}
