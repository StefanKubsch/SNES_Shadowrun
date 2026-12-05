// Decoded room bounds for the two projected camera axes. The compatibility
// source pointer precedes the first limit by one byte.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { cameraRoomRecord } from './room-records.mjs';
const MINIMUM_A = 1,
  MAXIMUM_A = 3,
  MINIMUM_B = 5,
  MAXIMUM_B = 7;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const views = new WeakMap();

// Raw-ROM and exceptional-cursor views retain late reads and only cache the most
// recent view per memory. Decoded bounds are immutable content.
export function cameraBoundsContent(mem, address) {
  const room = cameraRoomRecord(mem, address);
  if (room?.camera) {
    const [minimumA, maximumA, minimumB, maximumB] = room.camera;
    return { minimumA, maximumA, minimumB, maximumB };
  }
  const cached = views.get(mem);
  if (cached && cached.address === address) return cached.view;
  const view = {
    get minimumA() {
      if (room?.camera === null) return WORD_MASK;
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
