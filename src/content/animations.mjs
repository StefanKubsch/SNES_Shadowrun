// Traverse a loaded animation's picture words. A zero direction start deliberately
// reads the direction offsets as words, as the original format requires.
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
import { actionRecords } from './action-records.mjs';
export const FRAME_BANK = 0x8c;
export function frameWord(mem, address, offset) {
  const record = actionRecords(mem)?.directions.get(address - (FRAME_BANK << 16));
  if (record && offset >= 0 && offset % 2 === 0) {
    if (offset < 8) return record.offsets[offset] | (record.offsets[offset + 1] << BYTE_BITS);
    const frame = record.frames[(offset - 8) / 2];
    if (frame !== undefined) return frame;
  }
  return (
    mem.read8((address + offset) & LONG_MASK) |
    (mem.read8((address + offset + 1) & LONG_MASK) << BYTE_BITS)
  );
}
